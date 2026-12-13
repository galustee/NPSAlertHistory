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
  fetchRowsBefore,
  searchRows,
  fetchRowsForAlerts,
  type AlertRow,
  type ParkRow,
  type RowCursor,
} from '@/lib/alert-rows'
import { classifyChanges, groupAlerts, type AlertRecord, type Change } from '@/lib/alert-history'
import { categoryKey, type CategoryKey } from '@/lib/categories'
import { designationGroup } from '@/lib/designation'
import { CATEGORY_NAMES, formatCursor, parseCursor, type ChangeFilters } from '@/lib/filters'
import { dayKey } from '@/lib/time'
import { firstNpsDay, monthsBetween, RECORD_START_DAY } from '@/lib/timeline'
import { hazardCalendar, type HazardCalendar } from '@/lib/hazards'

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
  /** NPS date of the earliest recorded version (YYYY-MM-DD), if NPS gave one. */
  firstNpsDate: string | null
  /** When each edit (every version after the first) was captured, oldest first. */
  editSeenAt: string[]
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
  /** New alerts per month mentioning each hazard. */
  hazards: HazardCalendar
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
      firstNpsDate: firstNpsDay(r),
      editSeenAt: r.versions.slice(0, -1).map((v) => v.seenAt).reverse(),
    })
    const stat = perPark.get(r.parkId) ?? { active: 0, last: '' }
    if (r.isActive) {
      stat.active++
      activeByCategory[categoryKey(r.current.category)]++
    }
    if (r.current.seenAt > stat.last) stat.last = r.current.seenAt
    perPark.set(r.parkId, stat)
  }

  const hazards = hazardCalendar(records, monthsBetween(RECORD_START_DAY.slice(0, 7), dayKey(new Date()).slice(0, 7)))

  return {
    hazards,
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

export interface ChangePage {
  changes: ChangeWithPark[]
  /** Pass as `before` to get the next page; null when there is no more. */
  nextBefore: string | null
}

const PAGE_ROWS = 500
const MAX_PAGES = 8

function shiftDay(day: string, days: number): string {
  const d = new Date(day + 'T12:00:00Z')
  d.setUTCDate(d.getUTCDate() + days)
  return d.toISOString().slice(0, 10)
}

/**
 * Real changes (new alerts and edits), newest first, matching the filters.
 * Re-indexed copies with identical wording are never counted.
 */
export const getChanges = cached(async (filters: ChangeFilters, limit: number): Promise<ChangePage> => {
  const parks = await fetchParks()
  const parkById = new Map(parks.map((p) => [p.id, p]))
  const parkId = filters.park ? parks.find((p) => p.park_code === filters.park)?.id : undefined
  if (filters.park && !parkId) return { changes: [], nextBefore: null }
  const typeParks = filters.type
    ? new Set(parks.filter((p) => designationGroup(p.designation) === filters.type).map((p) => p.id))
    : null

  // Loose database bounds; exact day filtering happens in the display time zone below.
  const after = filters.from ? shiftDay(filters.from, -1) + 'T00:00:00Z' : undefined
  let cursor: RowCursor | undefined = filters.before ? parseCursor(filters.before) ?? undefined : undefined
  if (filters.to) {
    const upper = shiftDay(filters.to, 2) + 'T00:00:00Z'
    if (!cursor || upper < cursor.at) cursor = { at: upper }
  }

  const out: ChangeWithPark[] = []
  let exhausted = false
  let last: AlertRow | null = null
  for (let page = 0; page < MAX_PAGES && out.length < limit; page++) {
    const rows = await fetchRowsBefore({
      before: cursor,
      after,
      category: filters.category ? CATEGORY_NAMES[filters.category] : undefined,
      parkId,
      limit: PAGE_ROWS,
    })
    if (rows.length < PAGE_ROWS) exhausted = true
    if (rows.length === 0) break
    const history = await fetchRowsForAlerts(rows.map((r) => r.nps_alert_id))
    const changes = classifyChanges(rows, history)
    let i = 0
    for (const row of rows) {
      if (out.length >= limit) break
      last = row
      // classifyChanges keeps the input order, so walk both lists together.
      const c = changes[i]?.row.id === row.id ? changes[i++] : null
      if (!c) continue
      const day = dayKey(row.fetched_at)
      if (filters.from && day < filters.from) continue
      if (filters.to && day > filters.to) continue
      if (filters.kind && c.kind !== filters.kind) continue
      if (typeParks && !typeParks.has(row.park_id)) continue
      const p = parkById.get(row.park_id)
      out.push({ ...c, park: { code: p?.park_code ?? '', name: p?.name ?? 'Unknown park' } })
    }
    if (exhausted && out.length < limit) {
      last = null
      break
    }
    if (last) cursor = { at: last.fetched_at, id: last.id }
  }
  // Older than the lower date bound means nothing further can match.
  if (last && filters.from && dayKey(last.fetched_at) < filters.from) last = null
  return { changes: out, nextBefore: last ? formatCursor(last.fetched_at, last.id) : null }
}, 'changes')

/** Recent real changes (new alerts and edits), newest first. */
export async function getRecentChanges(limit: number): Promise<ChangeWithPark[]> {
  return (await getChanges({}, limit)).changes
}

export interface SearchHit {
  parkCode: string
  parkName: string
  alert: AlertRecord
  /** Wordings that contain the phrase, newest first. */
  matching: number
}

/** Alerts with any wording that contains the phrase, grouped by alert, newest first. */
export const searchAlerts = cached(async (phrase: string): Promise<SearchHit[]> => {
  const rows = await searchRows(phrase)
  if (rows.length === 0) return []
  const matchIds = new Set(rows.map((r) => r.id))
  const [history, parks] = await Promise.all([fetchRowsForAlerts(rows.map((r) => r.nps_alert_id)), fetchParks()])
  const parkById = new Map(parks.map((p) => [p.id, p]))
  return groupAlerts(history)
    .map((alert) => ({
      parkCode: parkById.get(alert.parkId)?.park_code ?? '',
      parkName: parkById.get(alert.parkId)?.name ?? 'Unknown park',
      alert,
      matching: alert.versions.filter((v) => matchIds.has(v.id)).length,
    }))
    .filter((h) => h.parkCode)
    .sort((a, b) => Number(b.alert.isActive) - Number(a.alert.isActive) || b.alert.current.seenAt.localeCompare(a.alert.current.seenAt))
}, 'search')
