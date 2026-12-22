// Pure helpers for lib/archive.ts: how the record is split into parts, and how
// the daily parts and the live part fit back together. No I/O.

import type { AlertRow, ParkRow } from '@/lib/alert-rows'
import { tidyParkName } from '@/lib/park-names'

export type StoredRow = Omit<AlertRow, 'is_active'>

/** A half-open range of capture times. `from` null means "from the beginning". */
export interface RowRange {
  from: string | null
  to: string
}

/** The small, often-changing part of the record. */
export interface LivePart {
  /** Version rows captured since the cutoff. */
  rows: StoredRow[]
  /** Version ids that are the current wording of an alert NPS still lists. */
  activeIds: string[]
  /** Removal times recorded recently, as [version id, removed_at]. */
  removed: [string, string][]
  /** Parks added recently. */
  parks: ParkRow[]
}

// A poll commits up to a minute after the capture time it writes, so a day is
// only treated as finished an hour into the next one.
const SETTLE_MS = 60 * 60 * 1000

const FIRST_MONTH = '2026-01'

/** Midnight UTC at the start of the day that is still being written. */
export function archiveCutoff(now: Date): string {
  return new Date(now.getTime() - SETTLE_MS).toISOString().slice(0, 10) + 'T00:00:00Z'
}

export function daysBefore(iso: string, days: number): string {
  return new Date(Date.parse(iso) - days * 86_400_000).toISOString()
}

/** One range per calendar month up to the cutoff; the last one may be partial. */
export function finishedRanges(cutoff: string): RowRange[] {
  const starts: string[] = []
  const d = new Date(`${FIRST_MONTH}-01T00:00:00Z`)
  while (d.getTime() < Date.parse(cutoff)) {
    starts.push(d.toISOString().slice(0, 10) + 'T00:00:00Z')
    d.setUTCMonth(d.getUTCMonth() + 1)
  }
  return starts.map((from, i) => ({ from: i === 0 ? null : from, to: starts[i + 1] ?? cutoff }))
}

/** Join the parts, taking active and removed state from the live part. */
export function mergeArchive(
  finished: StoredRow[][],
  dailyParks: ParkRow[],
  live: LivePart
): { rows: AlertRow[]; parks: ParkRow[] } {
  const stored = [...finished.flat(), ...live.rows]
  const active = new Set(live.activeIds)
  const activeAlerts = new Set(stored.filter((r) => active.has(r.id)).map((r) => r.nps_alert_id))
  const removed = new Map(live.removed)
  const rows = stored.map((r) => ({
    ...r,
    is_active: active.has(r.id),
    removed_at: activeAlerts.has(r.nps_alert_id) ? null : removed.get(r.id) ?? r.removed_at ?? null,
  }))
  const known = new Set(dailyParks.map((p) => p.id))
  const parks = [...dailyParks, ...live.parks.filter((p) => !known.has(p.id))]
  return { rows, parks: parks.map((p) => ({ ...p, name: tidyParkName(p.name) })) }
}
