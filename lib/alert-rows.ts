// Raw row access for the UI. Rows have the legacy per-version shape (one row
// per fetched version). They come from the in-memory copy in lib/archive.ts, so
// nothing here queries the database per page view.
//
// LANDLOG_FIXTURES=1 serves a small built-in dataset instead, so the UI can be
// developed and screenshotted without database credentials. It is never set
// in Vercel.

import type { Archive } from '@/lib/archive'
import { ERA2 } from '@/lib/data-model'
import { fetchAllRows } from '@/lib/supabase-paging'

export interface ParkRow {
  id: string
  park_code: string
  name: string
  designation: string | null
}

export interface AlertRow {
  id: string
  park_id: string
  nps_alert_id: string
  title: string
  description: string | null
  category: string | null
  url: string | null
  last_updated_by_nps: string | null
  fetched_at: string
  is_active: boolean
  removed_at?: string | null
}

export interface PollRunRow {
  id?: number
  started_at: string
  status: string
  era: string
  inferred: boolean
}

export const USE_FIXTURES = process.env.LANDLOG_FIXTURES === '1'

async function db() {
  const { supabase } = await import('@/lib/supabase')
  return supabase
}

/** Every park and version row. Shared with all other callers: never mutate the arrays. */
async function archive(): Promise<Archive> {
  if (USE_FIXTURES) {
    const { ALERT_ROWS, PARKS } = await import('@/lib/fixtures')
    return { rows: ALERT_ROWS, parks: PARKS }
  }
  return (await import('@/lib/archive')).getArchive()
}

/**
 * Wrap a computation over the whole record so it runs once per change to the
 * record (and per `key`, for results that also depend on the date).
 */
export function oncePerArchive<R>(compute: (data: Archive) => R, key: () => string): () => Promise<R> {
  let last: { data: Archive; key: string; value: R } | null = null
  return async () => {
    const data = await archive()
    const k = key()
    if (!last || last.data.rows !== data.rows || last.key !== k) last = { data, key: k, value: compute(data) }
    return last.value
  }
}

export async function fetchParks(): Promise<ParkRow[]> {
  return (await archive()).parks
}

export async function fetchParksByCode(code: string): Promise<ParkRow[]> {
  const clean = code.toLowerCase()
  const candidates = [clean, `es-es/${clean}`]
  return (await archive()).parks
    .filter((p) => candidates.includes(p.park_code.toLowerCase()))
    // Prefer the exact canonical row first when both exist.
    .sort((a, b) => Number(b.park_code === clean) - Number(a.park_code === clean))
}

export async function fetchParkRowsForIds(parkIds: string[]): Promise<AlertRow[]> {
  const ids = new Set(parkIds)
  return (await archive()).rows.filter((r) => ids.has(r.park_id))
}

export async function fetchRowsForAlerts(npsAlertIds: string[]): Promise<AlertRow[]> {
  const ids = new Set(npsAlertIds)
  return (await archive()).rows.filter((r) => ids.has(r.nps_alert_id))
}

/** Fetch version rows for a park whose nps_alert_id starts with `prefix` (case-insensitive). */
export async function fetchParkRowsByAlertPrefix(parkIds: string[], prefix: string): Promise<AlertRow[]> {
  if (!prefix) return []
  const ids = new Set(parkIds)
  const needle = prefix.toLowerCase()
  return (await archive()).rows.filter(
    (r) => ids.has(r.park_id) && r.nps_alert_id.toLowerCase().startsWith(needle)
  )
}

/** Position in the newest-first order (fetched_at desc, id asc). */
export interface RowCursor {
  at: string
  id?: string
}

/** A page of version rows, newest first, strictly after `before` in that order. */
export async function fetchRowsBefore(opts: {
  before?: RowCursor
  after?: string
  category?: string
  parkId?: string
  limit: number
}): Promise<AlertRow[]> {
  // Cursors carry milliseconds while the database keeps microseconds, so
  // compare whole milliseconds or rows from the cursor's own poll are skipped.
  const before = opts.before ? Date.parse(opts.before.at) : Infinity
  const beforeId = opts.before?.id
  const after = opts.after ? Date.parse(opts.after) : -Infinity
  return (await archive()).rows
    .filter(
      (r) => (!opts.category || r.category === opts.category) && (!opts.parkId || r.park_id === opts.parkId)
    )
    .map((row) => ({ row, at: Date.parse(row.fetched_at) }))
    .filter(({ row, at }) => at >= after && (at < before || (!!beforeId && at === before && row.id > beforeId)))
    .sort((a, b) => b.at - a.at || (a.row.id < b.row.id ? -1 : 1))
    .slice(0, opts.limit)
    .map(({ row }) => row)
}

/** Version rows whose title or description contains the phrase (case insensitive). */
export async function searchRows(phrase: string): Promise<AlertRow[]> {
  const needle = phrase.toLowerCase()
  return (await archive()).rows.filter(
    (r) => r.title.toLowerCase().includes(needle) || (r.description ?? '').toLowerCase().includes(needle)
  )
}

/**
 * Completed poll attempts logged in `poll_runs` (Era 2 only). Returns an
 * empty list under fixtures, legacy mode, or if the table is unavailable so
 * coverage displays degrade gracefully instead of breaking /trends.
 */
export async function fetchPollRuns(sinceIso = '2026-12-01T00:00:00Z'): Promise<PollRunRow[]> {
  if (USE_FIXTURES || !ERA2) return []
  try {
    const supabase = await db()
    return await fetchAllRows<PollRunRow>((from, to) =>
      supabase
        .from('poll_runs')
        .select('id, started_at, status, era, inferred')
        .eq('inferred', false)
        .gte('started_at', sinceIso)
        .order('started_at')
        .order('id')
        .range(from, to)
    )
  } catch (err) {
    console.error('fetchPollRuns error:', err)
    return []
  }
}

