// Server-side data access for pages. Pages call these directly; they never
// fetch the site's own API routes.
//
// Pages render per request (so builds never need the database) and results are
// held in Next's data cache for five minutes under the 'alerts' tag. Rows come
// through ALERT_ROWS, so everything here works before and after the era 2
// cutover.

import { cache } from 'react'
import { unstable_cache } from 'next/cache'
import {
  fetchEveryRow,
  fetchParkByCode,
  fetchParkRows,
  fetchParks,
  fetchRecentRows,
  fetchRowsForAlerts,
  type ParkRow,
} from '@/lib/alert-rows'
import { classifyChanges, groupAlerts, type AlertRecord, type Change } from '@/lib/alert-history'
import { categoryKey, type CategoryKey } from '@/lib/categories'
import { designationGroup } from '@/lib/designation'

const REVALIDATE_SECONDS = 300

function cached<A extends unknown[], R>(fn: (...args: A) => Promise<R>, key: string) {
  return cache(unstable_cache(fn, [key], { revalidate: REVALIDATE_SECONDS, tags: ['alerts'] }))
}

export interface AlertSummary {
  parkCode: string
  parkName: string
  npsAlertId: string
  title: string
  category: string | null
  isActive: boolean
  firstSeenAt: string
  latestSeenAt: string
  versionCount: number
}

export interface ParkSummary {
  code: string
  name: string
  designation: string | null
  group: string
  activeAlerts: number
  lastChangeAt: string | null
}

export interface SiteIndex {
  parks: ParkSummary[]
  alerts: AlertSummary[]
  activeByCategory: Record<CategoryKey, number>
}

/** One pass over every row: per-park and per-alert summaries for the directory and home page. */
export const getSiteIndex = cached(async (): Promise<SiteIndex> => {
  const [parks, rows] = await Promise.all([fetchParks(), fetchEveryRow()])
  const parkById = new Map(parks.map((p) => [p.id, p]))
  const records = groupAlerts(rows)

  const alerts: AlertSummary[] = []
  const perPark = new Map<string, { active: number; last: string }>()
  const activeByCategory: Record<CategoryKey, number> = { closure: 0, danger: 0, caution: 0, info: 0, other: 0 }

  for (const r of records) {
    const park = parkById.get(r.parkId)
    if (!park?.park_code) continue
    alerts.push({
      parkCode: park.park_code,
      parkName: park.name,
      npsAlertId: r.npsAlertId,
      title: r.current.title,
      category: r.current.category,
      isActive: r.isActive,
      firstSeenAt: r.firstSeenAt,
      latestSeenAt: r.current.seenAt,
      versionCount: r.versions.length,
    })
    const stat = perPark.get(r.parkId) ?? { active: 0, last: '' }
    if (r.isActive) {
      stat.active++
      activeByCategory[categoryKey(r.current.category)]++
    }
    if (r.current.seenAt > stat.last) stat.last = r.current.seenAt
    perPark.set(r.parkId, stat)
  }

  return {
    parks: parks
      .filter((p) => p.park_code)
      .map((p) => ({
        code: p.park_code,
        name: p.name,
        designation: p.designation,
        group: designationGroup(p.designation),
        activeAlerts: perPark.get(p.id)?.active ?? 0,
        lastChangeAt: perPark.get(p.id)?.last || null,
      }))
      .sort((a, b) => a.name.localeCompare(b.name)),
    alerts,
    activeByCategory,
  }
}, 'site-index')

export interface ParkStats {
  recorded: number
  firstSeenThisYear: number
  mostEdited: AlertRecord | null
}

export interface ParkDetail {
  park: ParkRow
  current: AlertRecord[]
  past: AlertRecord[]
  stats: ParkStats
}

export const getPark = cached(async (code: string): Promise<ParkDetail | null> => {
  const park = await fetchParkByCode(code.toLowerCase())
  if (!park) return null
  const records = groupAlerts(await fetchParkRows(park.id))
  const newestFirst = (a: AlertRecord, b: AlertRecord) => b.current.seenAt.localeCompare(a.current.seenAt)
  const year = String(new Date().getUTCFullYear())
  const mostEdited = records.reduce<AlertRecord | null>(
    (best, r) => (r.versions.length > 1 && (!best || r.versions.length > best.versions.length) ? r : best),
    null
  )
  return {
    park,
    current: records.filter((r) => r.isActive).sort(newestFirst),
    past: records.filter((r) => !r.isActive).sort(newestFirst),
    stats: {
      recorded: records.length,
      firstSeenThisYear: records.filter((r) => r.firstSeenAt.startsWith(year)).length,
      mostEdited,
    },
  }
}, 'park')

export interface AlertDetail {
  park: ParkRow
  alert: AlertRecord
}

export const getAlert = cached(async (code: string, npsAlertId: string): Promise<AlertDetail | null> => {
  const park = await fetchParkByCode(code.toLowerCase())
  if (!park) return null
  const rows = (await fetchRowsForAlerts([npsAlertId])).filter((r) => r.park_id === park.id)
  const [alert] = groupAlerts(rows)
  return alert ? { park, alert } : null
}, 'alert')

export interface ChangeWithPark extends Change {
  park: { code: string; name: string }
}

/** Recent real changes (new alerts and edits), newest first. */
export const getRecentChanges = cached(async (limit: number): Promise<ChangeWithPark[]> => {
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
}, 'recent-changes')
