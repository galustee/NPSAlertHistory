// System-wide figures for /numbers, computed from the cached site index.
// Each figure is also served as CSV from /numbers/data/<name>.csv.

import type { AlertSummary, ParkSummary } from '@/lib/queries'
import { CATEGORY_ORDER, categoryKey, type CategoryKey } from '@/lib/categories'
import { dayKey } from '@/lib/time'
import { postedDay, RECORD_START_DAY, weekOf, weeksBetween } from '@/lib/timeline'

export type MainCategory = Exclude<CategoryKey, 'other'>

export interface WeeklySeries {
  /** Monday of each week, YYYY-MM-DD. */
  weeks: string[]
  /** New alerts per week, by the day they were posted (see postedDay). */
  posted: number[]
  /** Edits captured per week. */
  edits: number[]
  /** New alerts per week by category, for the CSV. */
  byCategory: Record<MainCategory, number[]>
}

/**
 * New alerts and edits per week. Starts with the first full week of the
 * record. An alert counts as new in the week it was posted, which leaves out
 * alerts that were already up before the record began however late the
 * collector first saw them.
 */
export function weeklyActivity(alerts: AlertSummary[], now: string): WeeklySeries {
  const firstWeek = weekOf(RECORD_START_DAY)
  const weeks = weeksBetween(RECORD_START_DAY, dayKey(now)).filter((w) => w !== firstWeek || firstWeek === RECORD_START_DAY)
  const index = new Map(weeks.map((w, i) => [w, i]))
  const posted = weeks.map(() => 0)
  const edits = weeks.map(() => 0)
  const byCategory = Object.fromEntries(CATEGORY_ORDER.map((k) => [k, weeks.map(() => 0)])) as Record<MainCategory, number[]>
  for (const a of alerts) {
    const day = postedDay(a.firstSeenAt, a.firstNpsDate)
    const i = day >= RECORD_START_DAY ? index.get(weekOf(day)) : undefined
    if (i !== undefined) {
      posted[i]++
      const key = categoryKey(a.category)
      if (key !== 'other') byCategory[key][i]++
    }
    for (const at of a.editSeenAt) {
      const j = index.get(weekOf(dayKey(at)))
      if (j !== undefined) edits[j]++
    }
  }
  return { weeks, posted, edits, byCategory }
}

export interface VersionBin {
  label: string
  min: number
  max: number
  alerts: number
}

const BINS: [string, number, number][] = [
  ['1', 1, 1],
  ['2', 2, 2],
  ['3–5', 3, 5],
  ['6–10', 6, 10],
  ['11–20', 11, 20],
  ['21–50', 21, 50],
  ['51+', 51, Infinity],
]

/** How many alerts have each number of versions, in widening bins. */
export function versionHistogram(alerts: AlertSummary[]): VersionBin[] {
  const bins = BINS.map(([label, min, max]) => ({ label, min, max, alerts: 0 }))
  for (const a of alerts) {
    const bin = bins.find((b) => a.versionCount >= b.min && a.versionCount <= b.max)
    if (bin) bin.alerts++
  }
  return bins
}

const BARE_DATE_OR_PREFIX =
  /^(?:update(?:d)?\s*)?(?:(?:jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z.]*\s+\d{1,2}(?:st|nd|rd|th)?(?:,?\s*\d{2,4})?|\d{1,2}\/\d{1,2}(?:\/\d{2,4})?|\d{4}-\d{2}-\d{2}|alert|notice|update|advisory)$/i

/**
 * The recurring part of a title: the text before a colon (not inside a clock
 * time like "8:00") or dash that introduces a status ("Paradise Road Status:
 * Gate closed" → "Paradise Road Status"), with trailing date/time stamps
 * stripped. Bare date prefixes ("Sept 1: Road Closed") fall through to the
 * substantive part or full title.
 */
export function titleStem(title: string): string {
  const clean = title.trim().replace(/\s+/g, ' ')
  // Split on a non-time colon (skip ":00", ":30", etc.) or spaced dash.
  const m = clean.match(/^(.{3,64}?)\s*(?:(?::(?!\d{2}\b))|\s[-–—]\s)\s*(.+)$/)
  let stem = clean
  if (m) {
    const left = m[1].trim()
    const right = m[2].trim()
    if (BARE_DATE_OR_PREFIX.test(left)) {
      stem = right.length >= 6 ? right : clean
    } else if (left.length >= 6) {
      stem = left
    }
  }
  // Drop trailing date/time stamps such as "4/21/26 8:00 AM" or "12/14 - 12/17".
  const stripped = stem
    .replace(/\s+(?:on\s+|for\s+|as\s+of\s+)?\d{1,2}\/\d{1,2}(?:\/\d{2,4})?(?:\s*(?:[-–—]\s*\d{1,2}\/\d{1,2}(?:\/\d{2,4})?|\d{1,2}(?::\d{2})?\s*(?:a\.?m\.?|p\.?m\.?)?.*))?$/i, '')
    .replace(/\s+(?:at\s+)?\d{1,2}:\d{2}(?:\s*(?:a\.?m\.?|p\.?m\.?))?.*$/i, '')
    .trim()
  return stripped.length >= 6 && !BARE_DATE_OR_PREFIX.test(stripped) ? stripped : stem
}

export interface EditedGroup {
  parkCode: string
  parkName: string
  stem: string
  /** Separate NPS alerts that share the stem. */
  alerts: number
  versions: number
  /** The alert in the group with the most versions, to link to. */
  top: AlertSummary
}

/**
 * Most-edited subjects: alerts grouped by park and title stem, since NPS
 * often re-posts a status board as a new alert rather than editing it.
 */
export function mostEditedGroups(alerts: AlertSummary[], n = 10): EditedGroup[] {
  const by = new Map<string, EditedGroup>()
  for (const a of alerts) {
    const stem = titleStem(a.title)
    const key = `${a.parkCode}|${stem.toLowerCase()}`
    const g = by.get(key) ?? { parkCode: a.parkCode, parkName: a.parkName, stem, alerts: 0, versions: 0, top: a }
    g.alerts++
    g.versions += a.versionCount
    if (a.versionCount > g.top.versionCount) g.top = a
    by.set(key, g)
  }
  return [...by.values()]
    .filter((g) => g.versions > g.alerts)
    .sort((a, b) => b.versions - a.versions || a.stem.localeCompare(b.stem))
    .slice(0, n)
}

export interface ParkActivity {
  code: string
  name: string
  alerts: number
  versions: number
  current: number
}

/** Parks ranked by alerts recorded. */
export function busiestParks(alerts: AlertSummary[], parks: ParkSummary[], n = 10): ParkActivity[] {
  const by = new Map<string, ParkActivity>()
  const names = new Map(parks.map((p) => [p.code, p.name]))
  for (const a of alerts) {
    const p = by.get(a.parkCode) ?? { code: a.parkCode, name: names.get(a.parkCode) ?? a.parkName, alerts: 0, versions: 0, current: 0 }
    p.alerts++
    p.versions += a.versionCount
    if (a.isActive) p.current++
    by.set(a.parkCode, p)
  }
  return [...by.values()].sort((a, b) => b.alerts - a.alerts || b.versions - a.versions).slice(0, n)
}

export interface Staleness {
  postedNow: number
  /** Posted now and already up before the record began. */
  beforeRecord: number
  /** Posted now with no change captured in the last 180 days. */
  unchanged180: number
}

export function staleness(alerts: AlertSummary[], now: string): Staleness {
  const cutoff = new Date(Date.parse(now) - 180 * 86_400_000).toISOString()
  let postedNow = 0
  let beforeRecord = 0
  let unchanged180 = 0
  for (const a of alerts) {
    if (!a.isActive) continue
    postedNow++
    if (postedDay(a.firstSeenAt, a.firstNpsDate) < RECORD_START_DAY) beforeRecord++
    if (a.latestSeenAt < cutoff) unchanged180++
  }
  return { postedNow, beforeRecord, unchanged180 }
}

export type AgeBucketKey = 'lt7' | 'd7_30' | 'd30_90' | 'd90_180' | 'gte180'

export interface AgedAlertSample {
  parkCode: string
  parkName: string
  npsAlertId: string
  title: string
  category: string | null
  daysUnchanged: number
  latestSeenAt: string
  versionCount: number
}

export interface AlertAgeBucket {
  key: AgeBucketKey
  label: string
  shortLabel: string
  count: number
  /** Up to 10 oldest active alerts in this bucket, oldest first. */
  samples: AgedAlertSample[]
}

const AGE_BUCKETS: { key: AgeBucketKey; label: string; shortLabel: string; min: number; max: number }[] = [
  { key: 'lt7', label: 'Under 7 days', shortLabel: '< 7d', min: 0, max: 7 },
  { key: 'd7_30', label: '7–30 days', shortLabel: '7–30d', min: 7, max: 30 },
  { key: 'd30_90', label: '30–90 days', shortLabel: '30–90d', min: 30, max: 90 },
  { key: 'd90_180', label: '90–180 days', shortLabel: '90–180d', min: 90, max: 180 },
  { key: 'gte180', label: '180+ days (stale)', shortLabel: '180+d', min: 180, max: Infinity },
]

/** Active alerts bucketed by how many days have elapsed since their last recorded change. */
export function alertAgeDistribution(alerts: AlertSummary[], now: string): AlertAgeBucket[] {
  const nowMs = Date.parse(now)
  const buckets = AGE_BUCKETS.map((b) => ({
    key: b.key,
    label: b.label,
    shortLabel: b.shortLabel,
    min: b.min,
    max: b.max,
    items: [] as AgedAlertSample[],
  }))

  for (const a of alerts) {
    if (!a.isActive) continue
    const days = Math.max(0, Math.floor((nowMs - Date.parse(a.latestSeenAt)) / 86_400_000))
    const bucket = buckets.find((b) => days >= b.min && days < b.max) ?? buckets[buckets.length - 1]
    bucket.items.push({
      parkCode: a.parkCode,
      parkName: a.parkName,
      npsAlertId: a.npsAlertId,
      title: a.title,
      category: a.category,
      daysUnchanged: days,
      latestSeenAt: a.latestSeenAt,
      versionCount: a.versionCount,
    })
  }

  return buckets.map(({ key, label, shortLabel, items }) => {
    items.sort((a, b) => b.daysUnchanged - a.daysUnchanged || a.latestSeenAt.localeCompare(b.latestSeenAt))
    return {
      key,
      label,
      shortLabel,
      count: items.length,
      samples: items.slice(0, 10),
    }
  })
}

function csvCell(v: unknown): string {
  const s = v === null || v === undefined ? '' : String(v)
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
}

export function toCsv(header: string[], rows: unknown[][]): string {
  return [header, ...rows].map((r) => r.map(csvCell).join(',')).join('\n') + '\n'
}
