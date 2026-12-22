import { alertKey, diffSnapshot, type KnownAlert, type PollDiff } from './diff-snapshot'
import type { NPSAlert } from './nps'

/** Storage operations the poller needs. Supabase in production, pg in tests. */
export interface PollStore {
  startRun(trigger: string): Promise<{ id: number; started_at: string }>
  /** True if another run is still marked running and started recently. */
  otherRunInProgress(runId: number): Promise<boolean>
  latestOkRun(): Promise<{ id: number; fetched: number | null } | null>
  /** Alerts currently believed to be live. */
  loadCurrent(): Promise<KnownAlert[]>
  /** Everything known about these NPS alert ids, current or not. */
  loadByNpsId(npsAlertIds: string[]): Promise<KnownAlert[]>
  applyPoll(args: {
    runId: number
    baseRunId: number | null
    diff: PollDiff
    parks: ParkInfo[]
    npsTotal: number
  }): Promise<Record<string, number>>
  finishRun(runId: number, status: 'failed' | 'skipped', error: string | null): Promise<void>
}

export interface ParkInfo {
  park_code: string
  name: string
  designation: string | null
}

export type PollResult =
  | { status: 'ok'; runId: number; counts: Record<string, number>; removalsSkipped: boolean; duplicates: number }
  | { status: 'skipped'; runId: number; reason: string }
  | { status: 'failed'; runId: number; error: string }

export async function runPoll(
  store: PollStore,
  fetchFeed: () => Promise<{ alerts: NPSAlert[]; total: number }>,
  parkInfo: (parkCode: string) => ParkInfo,
  trigger: string
): Promise<PollResult> {
  const run = await store.startRun(trigger)
  try {
    if (await store.otherRunInProgress(run.id)) {
      await store.finishRun(run.id, 'skipped', 'another run in progress')
      return { status: 'skipped', runId: run.id, reason: 'another run in progress' }
    }

    // Read the baseline before fetching so the diff is never newer than its base.
    const base = await store.latestOkRun()
    const current = await store.loadCurrent()
    const feed = await fetchFeed()

    // Look up past alerts only for feed entries that are not current, instead
    // of reading every alert ever recorded on each poll. This read is newer
    // than the baseline, which is safe: apply_poll rejects the diff if another
    // poll finished in between.
    const currentKeys = new Set(current.map(k => alertKey(k.park_code, k.nps_alert_id)))
    const others = feed.alerts.filter(a => !currentKeys.has(alertKey(a.parkCode, a.id))).map(a => a.id)
    const past = others.length > 0 ? await store.loadByNpsId([...new Set(others)]) : []
    const known = [...current, ...past.filter(k => !currentKeys.has(alertKey(k.park_code, k.nps_alert_id)))]

    const diff = diffSnapshot(known, feed.alerts, { previousFeedSize: base?.fetched ?? null })
    const parks = Array.from(new Set(feed.alerts.map(a => a.parkCode))).map(parkInfo)

    const counts = await store.applyPoll({
      runId: run.id,
      baseRunId: base?.id ?? null,
      diff,
      parks,
      npsTotal: feed.total,
    })
    return { status: 'ok', runId: run.id, counts, removalsSkipped: diff.removals_skipped, duplicates: diff.duplicates }
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err)
    await store.finishRun(run.id, 'failed', message).catch(() => {})
    return { status: 'failed', runId: run.id, error: message }
  }
}
