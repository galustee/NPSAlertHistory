import { contentHash } from './alert-hash'

/** One row of alerts_legacy. Timestamps as ISO strings in UTC. */
export interface LegacyRow {
  id: string
  park_id: string
  nps_alert_id: string
  title: string
  description: string | null
  category: string | null
  url: string | null
  last_updated_by_nps: string | null
  is_active: boolean | null
  fetched_at: string
}

export interface LegacyRun {
  started_at: string
  ok: boolean
}

export interface BackfillVersion {
  seq: number
  content_hash: string
  title: string
  description: string | null
  category: string | null
  url: string | null
  nps_date: string | null
  first_seen_at: string
  last_seen_at: string
  legacy_row_ids: string[]
}

export interface BackfillEvent {
  type: 'appeared' | 'edited' | 'removed'
  occurred_at: string
  not_before: string | null
  /** Index into versions; removed events point at the last version. */
  version_seq: number
}

export interface BackfillAlert {
  park_id: string
  nps_alert_id: string
  first_seen_at: string
  last_seen_at: string
  first_seen_censored: boolean
  is_current: boolean
  removed_at: string | null
  versions: BackfillVersion[]
  events: BackfillEvent[]
}

export interface BackfillResult {
  alerts: BackfillAlert[]
  legacyRows: number
  versions: number
  collapsed: number
}

// Collection began Jan 3, 2026. An alert first seen in the first week whose
// NPS date is 48 h or more older was already live: its true start is unknown.
const CENSOR_WINDOW_END = Date.parse('2026-01-10T00:00:00Z')
const CENSOR_MIN_AGE_MS = 48 * 3600 * 1000

const t = (iso: string) => Date.parse(iso)
const dateOnly = (v: string | null) => (v ? v.slice(0, 10) : null)

/**
 * Index of sorted successful legacy poll start times, to bound when a change
 * happened: the detecting poll is the latest one at or before the sighting,
 * and the change happened after the successful poll before that.
 */
export class RunIndex {
  private starts: number[]
  constructor(runs: LegacyRun[]) {
    this.starts = runs.filter(r => r.ok).map(r => t(r.started_at)).sort((a, b) => a - b)
  }
  /** Latest successful run that started strictly before `iso`'s detecting run. */
  notBefore(iso: string): string | null {
    const x = t(iso)
    // Detecting run: last start <= x.
    let lo = 0, hi = this.starts.length - 1, det = -1
    while (lo <= hi) {
      const mid = (lo + hi) >> 1
      if (this.starts[mid] <= x) { det = mid; lo = mid + 1 } else hi = mid - 1
    }
    const prev = det - 1
    return prev >= 0 ? new Date(this.starts[prev]).toISOString() : null
  }
  get last(): string | null {
    return this.starts.length ? new Date(this.starts[this.starts.length - 1]).toISOString() : null
  }
}

/**
 * Convert legacy version rows into the era 2 model. Pure and deterministic.
 *
 * `currentKeys` holds `park_id:nps_alert_id` for alerts in the NPS feed at
 * cutover; every other alert is closed with a removed event whose window runs
 * from its last sighting to the last legacy poll.
 */
export function buildBackfill(
  rows: LegacyRow[],
  runs: LegacyRun[],
  currentKeys: Set<string>,
  lastLegacyPoll: string
): BackfillResult {
  const index = new RunIndex(runs)
  const groups = new Map<string, LegacyRow[]>()
  for (const r of rows) {
    const k = `${r.park_id}:${r.nps_alert_id}`
    const g = groups.get(k)
    if (g) g.push(r)
    else groups.set(k, [r])
  }

  const alerts: BackfillAlert[] = []
  let versionTotal = 0

  for (const [key, g] of groups) {
    g.sort((a, b) =>
      t(a.fetched_at) - t(b.fetched_at) ||
      (a.last_updated_by_nps ?? '').localeCompare(b.last_updated_by_nps ?? '') ||
      a.id.localeCompare(b.id)
    )

    const versions: BackfillVersion[] = []
    for (const r of g) {
      const hash = contentHash(r)
      const last = versions[versions.length - 1]
      const nps = dateOnly(r.last_updated_by_nps)
      if (last && last.content_hash === hash) {
        // Consecutive duplicate: same wording, re-indexed by NPS.
        last.last_seen_at = r.fetched_at > last.last_seen_at ? r.fetched_at : last.last_seen_at
        if (nps && (!last.nps_date || nps > last.nps_date)) last.nps_date = nps
        last.legacy_row_ids.push(r.id)
      } else {
        versions.push({
          seq: versions.length + 1,
          content_hash: hash,
          title: r.title,
          description: r.description,
          category: r.category,
          url: r.url,
          nps_date: nps,
          first_seen_at: r.fetched_at,
          last_seen_at: r.fetched_at,
          legacy_row_ids: [r.id],
        })
      }
    }
    versionTotal += versions.length

    const first = g[0]
    const firstSeen = first.fetched_at
    const lastSeen = versions.reduce((m, v) => (v.last_seen_at > m ? v.last_seen_at : m), firstSeen)
    const firstNps = first.last_updated_by_nps ? t(first.last_updated_by_nps.slice(0, 10) + 'T00:00:00Z') : NaN
    const censored =
      t(firstSeen) < CENSOR_WINDOW_END && Number.isFinite(firstNps) && t(firstSeen) - firstNps >= CENSOR_MIN_AGE_MS

    const events: BackfillEvent[] = versions.map((v, i) => ({
      type: i === 0 ? 'appeared' : 'edited',
      occurred_at: v.first_seen_at,
      not_before: index.notBefore(v.first_seen_at),
      version_seq: v.seq,
    }))

    const isCurrent = currentKeys.has(key)
    let removedAt: string | null = null
    if (!isCurrent) {
      removedAt = lastLegacyPoll > lastSeen ? lastLegacyPoll : lastSeen
      events.push({
        type: 'removed',
        occurred_at: removedAt,
        not_before: lastSeen,
        version_seq: versions.length,
      })
    }

    alerts.push({
      park_id: first.park_id,
      nps_alert_id: first.nps_alert_id,
      first_seen_at: firstSeen,
      last_seen_at: lastSeen,
      first_seen_censored: censored,
      is_current: isCurrent,
      removed_at: removedAt,
      versions,
      events,
    })
  }

  return { alerts, legacyRows: rows.length, versions: versionTotal, collapsed: rows.length - versionTotal }
}

/**
 * Infer poll times for the period before GitHub's retained run history, from
 * clusters of `fetched_at` values (rows written by one poll land within
 * seconds of each other). These undercount: a poll that inserted nothing
 * leaves no trace.
 */
export function inferRuns(fetchedAts: string[], before: string, gapMs = 120_000): string[] {
  const xs = Array.from(new Set(fetchedAts.filter(f => f < before).map(t))).sort((a, b) => a - b)
  const out: string[] = []
  let clusterStart = -Infinity
  let prev = -Infinity
  for (const x of xs) {
    if (x - prev > gapMs) {
      clusterStart = x
      out.push(new Date(clusterStart).toISOString())
    }
    prev = x
  }
  return out
}
