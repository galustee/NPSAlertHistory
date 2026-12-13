// Raw row access for the UI. Rows have the legacy per-version shape (one row
// per fetched version), from the `alerts` table today or the `alerts_compat`
// view after the era 2 cutover (see lib/data-model.ts).
//
// LANDLOG_FIXTURES=1 serves a small built-in dataset instead, so the UI can be
// developed and screenshotted without database credentials. It is never set
// in Vercel.

import { ALERT_ROWS } from '@/lib/data-model'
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

export const USE_FIXTURES = process.env.LANDLOG_FIXTURES === '1'

const ROW_COLUMNS =
  'id, park_id, nps_alert_id, title, description, category, url, last_updated_by_nps, fetched_at, is_active'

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

export async function fetchParkByCode(code: string): Promise<ParkRow | null> {
  if (USE_FIXTURES) return (await fixtures()).PARKS.find((p) => p.park_code === code) ?? null
  const supabase = await db()
  const { data, error } = await supabase
    .from('parks')
    .select('id, park_code, name, designation')
    .eq('park_code', code)
    .maybeSingle()
  if (error) throw error
  return data
}

/** Lightweight rows for every alert version: enough to work out current status per alert. */
export async function fetchAllStatusRows(): Promise<
  Pick<AlertRow, 'park_id' | 'nps_alert_id' | 'fetched_at' | 'is_active'>[]
> {
  if (USE_FIXTURES) return (await fixtures()).ALERT_ROWS
  const supabase = await db()
  return fetchAllRows((from, to) =>
    supabase
      .from(ALERT_ROWS)
      .select('park_id, nps_alert_id, fetched_at, is_active')
      .order('fetched_at')
      .order('id')
      .range(from, to)
  )
}

export async function fetchParkRows(parkId: string): Promise<AlertRow[]> {
  if (USE_FIXTURES) return (await fixtures()).ALERT_ROWS.filter((r) => r.park_id === parkId)
  const supabase = await db()
  return fetchAllRows<AlertRow>((from, to) =>
    supabase
      .from(ALERT_ROWS)
      .select(ROW_COLUMNS)
      .eq('park_id', parkId)
      .order('fetched_at')
      .order('id')
      .range(from, to)
  )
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
  if (npsAlertIds.length === 0) return []
  if (USE_FIXTURES) {
    const ids = new Set(npsAlertIds)
    return (await fixtures()).ALERT_ROWS.filter((r) => ids.has(r.nps_alert_id))
  }
  const supabase = await db()
  return fetchAllRows<AlertRow>((from, to) =>
    supabase
      .from(ALERT_ROWS)
      .select(ROW_COLUMNS)
      .in('nps_alert_id', npsAlertIds)
      .order('fetched_at')
      .order('id')
      .range(from, to)
  )
}
