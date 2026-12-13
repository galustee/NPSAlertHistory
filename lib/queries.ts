// Server-side data access for pages. Pages call these directly; they never
// fetch the site's own API routes.

import { cache } from 'react'
import {
  fetchAllStatusRows,
  fetchParkByCode,
  fetchParkRows,
  fetchParks,
  fetchRecentRows,
  fetchRowsForAlerts,
  type ParkRow,
} from '@/lib/alert-rows'
import { activeAlertsByPark, classifyChanges, groupAlerts, type AlertRecord, type Change } from '@/lib/alert-history'
import { designationGroup } from '@/lib/designation'

export interface ParkSummary {
  code: string
  name: string
  designation: string | null
  group: string
  activeAlerts: number
  lastChangeAt: string | null
}

export const getParkDirectory = cache(async (): Promise<ParkSummary[]> => {
  const [parks, statusRows] = await Promise.all([fetchParks(), fetchAllStatusRows()])
  const stats = activeAlertsByPark(statusRows)
  return parks
    .filter((p) => p.park_code)
    .map((p) => ({
      code: p.park_code,
      name: p.name,
      designation: p.designation,
      group: designationGroup(p.designation),
      activeAlerts: stats.get(p.id)?.active ?? 0,
      lastChangeAt: stats.get(p.id)?.lastSeenChange ?? null,
    }))
    .sort((a, b) => a.name.localeCompare(b.name))
})

export interface ParkDetail {
  park: ParkRow
  current: AlertRecord[]
  past: AlertRecord[]
}

export const getPark = cache(async (code: string): Promise<ParkDetail | null> => {
  const park = await fetchParkByCode(code.toLowerCase())
  if (!park) return null
  const records = groupAlerts(await fetchParkRows(park.id))
  const newestFirst = (a: AlertRecord, b: AlertRecord) => b.current.seenAt.localeCompare(a.current.seenAt)
  return {
    park,
    current: records.filter((r) => r.isActive).sort(newestFirst),
    past: records.filter((r) => !r.isActive).sort(newestFirst),
  }
})

export interface ChangeWithPark extends Change {
  park: { code: string; name: string }
}

/** Recent real changes (new alerts and edits), newest first. */
export const getRecentChanges = cache(async (limit = 100): Promise<ChangeWithPark[]> => {
  // Over-fetch: identical re-indexed rows are dropped after classification.
  const recent = await fetchRecentRows(limit * 3)
  const [history, parks] = await Promise.all([
    fetchRowsForAlerts([...new Set(recent.map((r) => r.nps_alert_id))]),
    fetchParks(),
  ])
  const parkById = new Map(parks.map((p) => [p.id, p]))
  return classifyChanges(recent, history)
    .slice(0, limit)
    .map((c) => {
      const p = parkById.get(c.row.park_id)
      return { ...c, park: { code: p?.park_code ?? '', name: p?.name ?? 'Unknown park' } }
    })
})
