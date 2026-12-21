// Raw row access for the UI. Rows have the legacy per-version shape (one row
// per fetched version), from the `alerts` table today or the `alerts_compat`
// view after the era 2 cutover (see lib/data-model.ts).
//
// LANDLOG_FIXTURES=1 serves a small built-in dataset instead, so the UI can be
// developed and screenshotted without database credentials. It is never set
// in Vercel.

import { ALERT_ROWS, ERA2 } from '@/lib/data-model'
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

const LEGACY_COLUMNS =
  'id, park_id, nps_alert_id, title, description, category, url, last_updated_by_nps, fetched_at, is_active'
const ROW_COLUMNS = (ERA2 ? `${LEGACY_COLUMNS}, removed_at` : LEGACY_COLUMNS) as typeof LEGACY_COLUMNS

async function db() {
  const { supabase } = await import('@/lib/supabase')
  return supabase
}

async function fixtures() {
  return import('@/lib/fixtures')
}

export async function fetchParks(): Promise<ParkRow[]> {
  if (USE_FIXTURES) return (await fixtures()).PARKS
  const supabase = await db()
  return fetchAllRows<ParkRow>((from, to) =>
    supabase.from('parks').select('id, park_code, name, designation').order('name').order('id').range(from, to)
  )
}

export async function fetchParksByCode(code: string): Promise<ParkRow[]> {
  const clean = code.toLowerCase()
  const candidates = [clean, `es-es/${clean}`]
  if (USE_FIXTURES) {
    return (await fixtures()).PARKS.filter((p) => candidates.includes(p.park_code.toLowerCase()))
  }
  const supabase = await db()
  const { data, error } = await supabase
    .from('parks')
    .select('id, park_code, name, designation')
    .in('park_code', candidates)
  if (error) throw error
  const rows = (data ?? []) as ParkRow[]
  // Prefer the exact canonical row first when both exist.
  return rows.sort((a, b) => Number(b.park_code === clean) - Number(a.park_code === clean))
}

export async function fetchParkByCode(code: string): Promise<ParkRow | null> {
  const rows = await fetchParksByCode(code)
  return rows[0] ?? null
}

/** Every version row of every alert. Several thousand rows; callers cache the result they derive. */
export async function fetchEveryRow(): Promise<AlertRow[]> {
  if (USE_FIXTURES) return (await fixtures()).ALERT_ROWS
  const supabase = await db()
  return fetchAllRows<AlertRow>((from, to) =>
    supabase.from(ALERT_ROWS).select(ROW_COLUMNS).order('fetched_at').order('id').range(from, to)
  )
}

export async function fetchParkRows(parkId: string): Promise<AlertRow[]> {
  return fetchParkRowsForIds([parkId])
}

export async function fetchParkRowsForIds(parkIds: string[]): Promise<AlertRow[]> {
  const unique = [...new Set(parkIds)]
  if (unique.length === 0) return []
  if (USE_FIXTURES) {
    const ids = new Set(unique)
    return (await fixtures()).ALERT_ROWS.filter((r) => ids.has(r.park_id))
  }
  const supabase = await db()
  return fetchAllRows<AlertRow>((from, to) => {
    const q = supabase.from(ALERT_ROWS).select(ROW_COLUMNS)
    return (unique.length === 1 ? q.eq('park_id', unique[0]) : q.in('park_id', unique))
      .order('fetched_at')
      .order('id')
      .range(from, to)
  })
}

export async function fetchRecentRows(limit: number): Promise<AlertRow[]> {
  if (USE_FIXTURES) {
    return [...(await fixtures()).ALERT_ROWS]
      .sort((a, b) => b.fetched_at.localeCompare(a.fetched_at))
      .slice(0, limit)
  }
  const supabase = await db()
  const { data, error } = await supabase
    .from(ALERT_ROWS)
    .select(ROW_COLUMNS)
    .order('fetched_at', { ascending: false })
    .order('id')
    .limit(limit)
  if (error) throw error
  return (data ?? []) as AlertRow[]
}

export async function fetchRowsForAlerts(npsAlertIds: string[]): Promise<AlertRow[]> {
  const unique = [...new Set(npsAlertIds)]
  if (unique.length === 0) return []
  if (USE_FIXTURES) {
    const ids = new Set(unique)
    return (await fixtures()).ALERT_ROWS.filter((r) => ids.has(r.nps_alert_id))
  }
  const supabase = await db()
  // Chunk the id list so the request URL stays well under PostgREST's limit.
  const chunks: string[][] = []
  for (let i = 0; i < unique.length; i += 100) chunks.push(unique.slice(i, i + 100))
  const results = await Promise.all(
    chunks.map((ids) =>
      fetchAllRows<AlertRow>((from, to) =>
        supabase
          .from(ALERT_ROWS)
          .select(ROW_COLUMNS)
          .in('nps_alert_id', ids)
          .order('fetched_at')
          .order('id')
          .range(from, to)
      )
    )
  )
  return results.flat()
}

/** Fetch version rows for a park whose nps_alert_id starts with `prefix` (case-insensitive). */
export async function fetchParkRowsByAlertPrefix(parkIds: string[], prefix: string): Promise<AlertRow[]> {
  const unique = [...new Set(parkIds)]
  if (unique.length === 0 || !prefix) return []
  const needle = prefix.toLowerCase()
  if (USE_FIXTURES) {
    const ids = new Set(unique)
    return (await fixtures()).ALERT_ROWS.filter(
      (r) => ids.has(r.park_id) && r.nps_alert_id.toLowerCase().startsWith(needle)
    )
  }
  const supabase = await db()
  const pattern = `${likeEscape(prefix)}%`
  return fetchAllRows<AlertRow>((from, to) => {
    const q = supabase.from(ALERT_ROWS).select(ROW_COLUMNS)
    return (unique.length === 1 ? q.eq('park_id', unique[0]) : q.in('park_id', unique))
      .ilike('nps_alert_id', pattern)
      .order('fetched_at')
      .order('id')
      .range(from, to)
  })
}

/** Position in the newest-first order (fetched_at desc, id asc). */
export interface RowCursor {
  at: string
  id?: string
}

function isAfterCursor(r: AlertRow, c: RowCursor): boolean {
  return r.fetched_at < c.at || (!!c.id && r.fetched_at === c.at && r.id > c.id)
}

/** A page of version rows, newest first, strictly after `before` in that order. */
export async function fetchRowsBefore(opts: {
  before?: RowCursor
  after?: string
  category?: string
  parkId?: string
  limit: number
}): Promise<AlertRow[]> {
  if (USE_FIXTURES) {
    return [...(await fixtures()).ALERT_ROWS]
      .filter(
        (r) =>
          (!opts.before || isAfterCursor(r, opts.before)) &&
          (!opts.after || r.fetched_at >= opts.after) &&
          (!opts.category || r.category === opts.category) &&
          (!opts.parkId || r.park_id === opts.parkId)
      )
      .sort((a, b) => b.fetched_at.localeCompare(a.fetched_at) || a.id.localeCompare(b.id))
      .slice(0, opts.limit)
  }
  const supabase = await db()
  let q = supabase.from(ALERT_ROWS).select(ROW_COLUMNS)
  if (opts.before) {
    const at = opts.before.at
    q = opts.before.id
      ? q.or(`fetched_at.lt.${at},and(fetched_at.eq.${at},id.gt.${opts.before.id})`)
      : q.lt('fetched_at', at)
  }
  if (opts.after) q = q.gte('fetched_at', opts.after)
  if (opts.category) q = q.eq('category', opts.category)
  if (opts.parkId) q = q.eq('park_id', opts.parkId)
  const { data, error } = await q.order('fetched_at', { ascending: false }).order('id').limit(opts.limit)
  if (error) throw error
  return (data ?? []) as AlertRow[]
}

/** Escape LIKE wildcards in user input. */
function likeEscape(s: string): string {
  return s.replace(/[\\%_]/g, (c) => '\\' + c)
}

/**
 * Version rows whose title or description contains the phrase (case
 * insensitive). Era 2 will move this to Postgres full-text search.
 */
export async function searchRows(phrase: string, limit = 1000): Promise<AlertRow[]> {
  const needle = phrase.toLowerCase()
  if (USE_FIXTURES) {
    return (await fixtures()).ALERT_ROWS.filter(
      (r) => r.title.toLowerCase().includes(needle) || (r.description ?? '').toLowerCase().includes(needle)
    )
  }
  const supabase = await db()
  const pattern = `%${likeEscape(phrase)}%`
  const [byTitle, byBody] = await Promise.all([
    supabase.from(ALERT_ROWS).select(ROW_COLUMNS).ilike('title', pattern).order('fetched_at', { ascending: false }).limit(limit),
    supabase.from(ALERT_ROWS).select(ROW_COLUMNS).ilike('description', pattern).order('fetched_at', { ascending: false }).limit(limit),
  ])
  if (byTitle.error) throw byTitle.error
  if (byBody.error) throw byBody.error
  const seen = new Set<string>()
  const rows: AlertRow[] = []
  for (const r of [...(byTitle.data ?? []), ...(byBody.data ?? [])] as AlertRow[]) {
    if (!seen.has(r.id)) {
      seen.add(r.id)
      rows.push(r)
    }
  }
  return rows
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

