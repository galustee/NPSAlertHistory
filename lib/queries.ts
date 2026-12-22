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
  fetchParksByCode,
  fetchParkRowsForIds,
  fetchParks,
  fetchRowsBefore,
  searchRows,
  fetchRowsForAlerts,
  fetchParkRowsByAlertPrefix,
  type AlertRow,
  type ParkRow,
  type RowCursor,
} from '@/lib/alert-rows'
import { classifyChanges, groupAlerts, type AlertRecord, type Change } from '@/lib/alert-history'
import { designationGroup } from '@/lib/designation'
import { CATEGORY_NAMES, formatCursor, parseCursor, type ChangeFilters } from '@/lib/filters'
import { alertSlug, canonicalParkCode, parseAlertParam } from '@/lib/paths'
import { dayKey } from '@/lib/time'
import { firstNpsDay, postedDay } from '@/lib/timeline'
import { causeOf, type CauseKey } from '@/lib/causes'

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
  removedAt?: string | null
  versionCount: number
  /** NPS date of the earliest recorded version (YYYY-MM-DD), if NPS gave one. */
  firstNpsDate: string | null
  /** When each edit (every version after the first) was captured, oldest first. */
  editSeenAt: string[]
  /** The day it was posted, as best the record shows (see postedDay). */
  postedDay: string
  /** What its first wording is about, read from the words. */
  cause: CauseKey
}

/** One alert and every wording it has had, oldest first. */
export interface RewordedAlert {
  parkCode: string
  parkName: string
  npsAlertId: string
  title: string
  wordings: { seenAt: string; title: string }[]
}

export interface ParkSummary {
  code: string
  name: string
  designation: string | null
  group: string
  activeAlerts: number
  /** Total distinct alerts recorded in the archive for this unit. */
  recordedAlerts: number
}

export interface SiteIndex {
  parks: ParkSummary[]
  alerts: AlertSummary[]
  /** The alert with the most wordings. */
  mostReworded: RewordedAlert | null
}

/** One pass over every row: per-park and per-alert summaries for the directory and home page. */
export const getSiteIndex = cached(async (): Promise<SiteIndex> => {
  const [parks, rows] = await Promise.all([fetchParks(), fetchEveryRow()])
  const parkById = new Map(parks.map((p) => [p.id, p]))
  const records = groupAlerts(rows)

  const alerts: AlertSummary[] = []
  const perCode = new Map<string, { active: number; recorded: number }>()
  let mostReworded: RewordedAlert | null = null

  for (const r of records) {
    const park = parkById.get(r.parkId)
    if (!park?.park_code) continue
    const code = canonicalParkCode(park.park_code)
    const first = r.versions[r.versions.length - 1]
    alerts.push({
      parkCode: code,
      parkName: park.name,
      npsAlertId: r.npsAlertId,
      title: r.current.title,
      category: r.current.category,
      isActive: r.isActive,
      firstSeenAt: r.firstSeenAt,
      latestSeenAt: r.current.seenAt,
      removedAt: r.removedAt,
      versionCount: r.versions.length,
      firstNpsDate: firstNpsDay(r),
      editSeenAt: r.versions.slice(0, -1).map((v) => v.seenAt).reverse(),
      postedDay: postedDay(r.firstSeenAt, firstNpsDay(r)),
      cause: causeOf(first.title, first.description),
    })
    if (r.versions.length > 1 && r.versions.length > (mostReworded?.wordings.length ?? 1)) {
      mostReworded = {
        parkCode: code,
        parkName: park.name,
        npsAlertId: r.npsAlertId,
        title: r.current.title,
        wordings: r.versions.map((v) => ({ seenAt: v.seenAt, title: v.title })).reverse(),
      }
    }
    const stat = perCode.get(code) ?? { active: 0, recorded: 0 }
    stat.recorded++
    if (r.isActive) stat.active++
    perCode.set(code, stat)
  }

  // Collapse locale-prefixed park rows (e.g. "es-es/cham") into their canonical code.
  const canonicalParks = new Map<string, ParkRow>()
  for (const p of parks) {
    if (!p.park_code) continue
    const code = canonicalParkCode(p.park_code)
    const existing = canonicalParks.get(code)
    if (!existing || p.park_code.toLowerCase() === code) {
      canonicalParks.set(code, { ...p, park_code: code })
    }
  }

  return {
    mostReworded,
    parks: [...canonicalParks.values()]
      .map((p) => {
        const stat = perCode.get(p.park_code)
        return {
          code: p.park_code,
          name: p.name,
          designation: p.designation,
          group: designationGroup(p.designation),
          activeAlerts: stat?.active ?? 0,
          recordedAlerts: stat?.recorded ?? 0,
        }
      })
      .sort((a, b) => a.name.localeCompare(b.name)),
    alerts,
  }
}, 'site-index-4')

export interface DayPark {
  code: string
  name: string
}

export interface DayPosting {
  park: DayPark
  npsAlertId: string
  /** The wording as first posted, which may have changed since. */
  title: string
  description: string
  category: string | null
  cause: CauseKey
}

export interface DayRewording {
  park: DayPark
  npsAlertId: string
  before: { title: string; description: string; category: string | null }
  after: { title: string; description: string; category: string | null }
}

export interface DayRemoval {
  park: DayPark
  npsAlertId: string
  title: string
  postedDay: string
}

/** What parks posted, reworded and took down on one day (US Eastern). */
export interface DayLog {
  day: string
  posted: DayPosting[]
  reworded: DayRewording[]
  removed: DayRemoval[]
}

const wording = (v: AlertRecord['versions'][number]) => ({
  title: v.title,
  description: v.description,
  category: v.category,
})

const fetchRecords = cached(async (npsAlertIds: string[]): Promise<AlertRecord[]> => {
  return groupAlerts(await fetchRowsForAlerts(npsAlertIds))
}, 'records-by-id')

export async function getDayLog(index: SiteIndex, day: string): Promise<DayLog> {
  const posted = index.alerts.filter((a) => a.postedDay === day)
  const edited = index.alerts.filter((a) => a.editSeenAt.some((at) => dayKey(at) === day))
  const removed = index.alerts.filter((a) => !a.isActive && a.removedAt && dayKey(a.removedAt) === day)

  const ids = [...new Set([...posted, ...edited].map((a) => a.npsAlertId))].sort()
  const records = new Map((await fetchRecords(ids)).map((r) => [r.npsAlertId, r]))
  const park = (a: AlertSummary): DayPark => ({ code: a.parkCode, name: a.parkName })

  return {
    day,
    posted: posted.flatMap((a) => {
      const r = records.get(a.npsAlertId)
      if (!r) return []
      return [{ park: park(a), npsAlertId: a.npsAlertId, ...wording(r.versions[r.versions.length - 1]), cause: a.cause }]
    }),
    reworded: edited.flatMap((a) => {
      const versions = records.get(a.npsAlertId)?.versions ?? []
      // Versions are newest first. Compare the last wording of the day with the one that stood before it.
      const last = versions.findIndex((v) => dayKey(v.seenAt) <= day)
      let before = last
      while (before < versions.length && dayKey(versions[before].seenAt) === day) before++
      // Posted and reworded on the same day: the day's first wording is the starting point.
      if (before === versions.length) before = versions.length - 1
      if (last < 0 || before <= last) return []
      return [{ park: park(a), npsAlertId: a.npsAlertId, before: wording(versions[before]), after: wording(versions[last]) }]
    }),
    removed: removed.map((a) => ({ park: park(a), npsAlertId: a.npsAlertId, title: a.title, postedDay: a.postedDay })),
  }
}

export interface ParkDetail {
  park: ParkRow
  current: AlertRecord[]
  past: AlertRecord[]
}

export const getPark = cached(async (code: string): Promise<ParkDetail | null> => {
  const clean = canonicalParkCode(code)
  const matched = await fetchParksByCode(clean)
  if (matched.length === 0) return null
  const park: ParkRow = { ...matched[0], park_code: clean }
  const records = groupAlerts(await fetchParkRowsForIds(matched.map((p) => p.id)))
  const newestFirst = (a: AlertRecord, b: AlertRecord) => b.current.seenAt.localeCompare(a.current.seenAt)
  return {
    park,
    current: records.filter((r) => r.isActive).sort(newestFirst),
    past: records.filter((r) => !r.isActive).sort(newestFirst),
  }
}, 'park-2')

export interface AlertDetail {
  park: ParkRow
  alert: AlertRecord
}

export const getAlert = cached(async (code: string, rawAlertId: string): Promise<AlertDetail | null> => {
  const clean = canonicalParkCode(code)
  const matched = await fetchParksByCode(clean)
  if (matched.length === 0) return null
  const park: ParkRow = { ...matched[0], park_code: clean }
  const parkIds = matched.map((p) => p.id)
  const parsed = parseAlertParam(rawAlertId)
  const lookupKey = parsed.kind === 'prefix' ? parsed.prefix : parsed.id
  let rows = await fetchParkRowsByAlertPrefix(parkIds, lookupKey)
  if (parsed.kind === 'exact') {
    const exactLower = parsed.id.toLowerCase()
    rows = rows.filter((r) => r.nps_alert_id.toLowerCase() === exactLower)
  }
  const alerts = groupAlerts(rows)
  if (alerts.length === 0) return null
  if (alerts.length === 1) return { park, alert: alerts[0] }
  // Disambiguate in the vanishingly rare case of an 8-hex prefix collision within one park.
  const rawLower = rawAlertId.trim().toLowerCase()
  const bySlug = alerts.find((a) => alertSlug(a.npsAlertId, a.current.title) === rawLower)
  return { park, alert: bySlug ?? alerts[0] }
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
  const matchedParkIds = filters.park
    ? new Set(parks.filter((p) => canonicalParkCode(p.park_code) === filters.park).map((p) => p.id))
    : null
  if (filters.park && (!matchedParkIds || matchedParkIds.size === 0)) return { changes: [], nextBefore: null }
  const singleParkId = matchedParkIds && matchedParkIds.size === 1 ? [...matchedParkIds][0] : undefined
  const typeParks = filters.type
    ? new Set(parks.filter((p) => designationGroup(p.designation) === filters.type).map((p) => p.id))
    : null
  const needle = filters.q?.toLowerCase()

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
      parkId: singleParkId,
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
      if (matchedParkIds && !matchedParkIds.has(row.park_id)) continue
      if (typeParks && !typeParks.has(row.park_id)) continue
      if (
        needle &&
        !row.title.toLowerCase().includes(needle) &&
        !(row.description ?? '').toLowerCase().includes(needle)
      ) {
        continue
      }
      const p = parkById.get(row.park_id)
      out.push({
        ...c,
        park: {
          code: p?.park_code ? canonicalParkCode(p.park_code) : '',
          name: p?.name ?? 'Unknown park',
        },
      })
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
    .map((alert) => {
      const p = parkById.get(alert.parkId)
      return {
        parkCode: p?.park_code ? canonicalParkCode(p.park_code) : '',
        parkName: p?.name ?? 'Unknown park',
        alert,
        matching: alert.versions.filter((v) => matchIds.has(v.id)).length,
      }
    })
    .filter((h) => h.parkCode)
    .sort((a, b) => Number(b.alert.isActive) - Number(a.alert.isActive) || b.alert.current.seenAt.localeCompare(a.alert.current.seenAt))
}, 'search')
