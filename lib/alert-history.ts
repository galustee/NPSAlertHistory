// Pure functions that turn legacy-shaped version rows into alert records.
// Kept free of I/O so they can be unit tested.

import type { AlertRow } from '@/lib/alert-rows'

export interface AlertVersion {
  id: string
  title: string
  description: string
  category: string | null
  url: string | null
  /** NPS lastIndexedDate: a calendar date, never a time. */
  npsDate: string | null
  /** When the poller first captured this wording. */
  seenAt: string
}

export interface AlertRecord {
  npsAlertId: string
  parkId: string
  /** Newest wording. */
  current: AlertVersion
  /** Distinct wordings, newest first. Re-indexed copies with identical text are dropped. */
  versions: AlertVersion[]
  firstSeenAt: string
  isActive: boolean
  removedAt: string | null
}

export function sameWording(
  a: Pick<AlertRow, 'title' | 'description' | 'category' | 'url'>,
  b: Pick<AlertRow, 'title' | 'description' | 'category' | 'url'>
): boolean {
  return (
    a.title === b.title &&
    (a.description ?? '') === (b.description ?? '') &&
    (a.category ?? '') === (b.category ?? '') &&
    (a.url ?? '') === (b.url ?? '')
  )
}

function toVersion(row: AlertRow): AlertVersion {
  return {
    id: row.id,
    title: row.title,
    description: row.description ?? '',
    category: row.category,
    url: row.url,
    npsDate: row.last_updated_by_nps,
    seenAt: row.fetched_at,
  }
}

const byFetchedAt = (a: AlertRow, b: AlertRow) =>
  a.fetched_at.localeCompare(b.fetched_at) || a.id.localeCompare(b.id)

/** Group version rows (any order) into one record per NPS alert. */
export function groupAlerts(rows: AlertRow[]): AlertRecord[] {
  const groups = new Map<string, AlertRow[]>()
  for (const row of rows) {
    const list = groups.get(row.nps_alert_id)
    if (list) list.push(row)
    else groups.set(row.nps_alert_id, [row])
  }

  const records: AlertRecord[] = []
  for (const [npsAlertId, list] of groups) {
    list.sort(byFetchedAt)
    const distinct: AlertRow[] = []
    for (const row of list) {
      const prev = distinct[distinct.length - 1]
      if (!prev || !sameWording(prev, row)) distinct.push(row)
    }
    const newest = list[list.length - 1]
    const versions = distinct.map(toVersion).reverse()
    records.push({
      npsAlertId,
      parkId: newest.park_id,
      current: versions[0],
      versions,
      firstSeenAt: list[0].fetched_at,
      isActive: newest.is_active === true,
      removedAt: newest.removed_at ?? null,
    })
  }
  return records
}

/** Current status per alert from lightweight rows: the newest row decides. */
export function activeAlertsByPark(
  rows: Pick<AlertRow, 'park_id' | 'nps_alert_id' | 'fetched_at' | 'is_active'>[]
): Map<string, { active: number; lastSeenChange: string }> {
  const newest = new Map<string, (typeof rows)[number]>()
  const lastChange = new Map<string, string>()
  for (const r of rows) {
    const prev = newest.get(r.nps_alert_id)
    if (!prev || r.fetched_at >= prev.fetched_at) newest.set(r.nps_alert_id, r)
    const lc = lastChange.get(r.park_id)
    if (!lc || r.fetched_at > lc) lastChange.set(r.park_id, r.fetched_at)
  }
  const out = new Map<string, { active: number; lastSeenChange: string }>()
  for (const [parkId, at] of lastChange) out.set(parkId, { active: 0, lastSeenChange: at })
  for (const r of newest.values()) {
    if (r.is_active) out.get(r.park_id)!.active++
  }
  return out
}

export type ChangeKind = 'posted' | 'edited'

export interface Change {
  kind: ChangeKind
  row: AlertRow
  /** The wording this one replaced, for edits. */
  previous: AlertRow | null
}

/**
 * Classify recent rows as new alerts or edits, dropping rows whose wording is
 * identical to the version before (NPS re-indexing, not a real change).
 * `history` must contain every row for the alerts in `recent`.
 */
export function classifyChanges(recent: AlertRow[], history: AlertRow[]): Change[] {
  const byAlert = new Map<string, AlertRow[]>()
  for (const row of history) {
    const list = byAlert.get(row.nps_alert_id)
    if (list) list.push(row)
    else byAlert.set(row.nps_alert_id, [row])
  }
  for (const list of byAlert.values()) list.sort(byFetchedAt)

  const changes: Change[] = []
  for (const row of recent) {
    const list = byAlert.get(row.nps_alert_id) ?? [row]
    const idx = list.findIndex((r) => r.id === row.id)
    const previous = idx > 0 ? list[idx - 1] : null
    if (!previous) {
      changes.push({ kind: 'posted', row, previous: null })
    } else if (!sameWording(previous, row)) {
      changes.push({ kind: 'edited', row, previous })
    }
  }
  return changes
}
