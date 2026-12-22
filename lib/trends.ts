// What the Trends page draws, worked out from the site index. Pure, so it can be tested.

import type { MainCategory } from '@/lib/analytics'
import { CATEGORY_ORDER, categoryKey } from '@/lib/categories'
import type { AlertSummary, ParkSummary } from '@/lib/queries'
import { dayKey } from '@/lib/time'
import { postedDay, RECORD_START_DAY } from '@/lib/timeline'

const DAY = 86_400_000
const CATEGORIES = CATEGORY_ORDER.filter((c): c is MainCategory => c !== 'other')
export type CategoryCounts = Record<MainCategory, number>
const none = (): CategoryCounts => ({ closure: 0, danger: 0, caution: 0, info: 0 })

const posted = (a: AlertSummary) => postedDay(a.firstSeenAt, a.firstNpsDate)
const noon = (day: string) => Date.parse(day + 'T12:00:00Z')
const addDays = (day: string, n: number) => new Date(noon(day) + n * DAY).toISOString().slice(0, 10)

export interface PostedWeek {
  /** Monday, or the first day of the record. */
  from: string
  /** Sunday, or today. */
  to: string
  counts: CategoryCounts
  total: number
}

/** New alerts per week, Monday to Sunday, from the start of the record to today. */
export function postedWeeks(alerts: AlertSummary[], now: string): PostedWeek[] {
  const today = dayKey(now)
  const weeks: PostedWeek[] = []
  const byDay = new Map<string, PostedWeek>()
  for (let day = RECORD_START_DAY; day <= today; day = addDays(day, 1)) {
    if (weeks.length === 0 || new Date(noon(day)).getUTCDay() === 1) weeks.push({ from: day, to: day, counts: none(), total: 0 })
    const week = weeks[weeks.length - 1]
    week.to = day
    byDay.set(day, week)
  }
  for (const a of alerts) {
    const week = byDay.get(posted(a))
    const category = categoryKey(a.category)
    if (!week || category === 'other') continue
    week.counts[category]++
    week.total++
  }
  return weeks
}

/**
 * Through this day the collector copied only the first 50 alerts of the NPS
 * feed, then caught up, so days up to it can't be compared with later ones.
 */
export const PARTIAL_THROUGH = '2026-01-09'

/** An alert as it was first worded: NPS sometimes reuses one for something else later. */
export interface PostedAlert {
  day: string
  parkCode: string
  parkName: string
  npsAlertId: string
  title: string
  category: string | null
}

export interface BusyDay {
  day: string
  alerts: number
  parks: number
  /** A few of that day's alerts, one per park, about what most of them were about. */
  examples: PostedAlert[]
}

const COMMON = new Set(
  ('the and for with from that this are was will due into area areas park parks national service alert alerts notice update updated ' +
    'advisory information caution danger all not has have been near through until open closed closing closure closures close closes ' +
    'temporary temporarily remain remains effective today now new visitor visitors center site unit monument historic recreation ' +
    'memorial preserve seashore river lake trail trails road roads north south east west upper lower main between effect hours ' +
    'status delayed delay opening early january february march april may june july august september october november december ' +
    'monday tuesday wednesday thursday friday saturday sunday weekend').split(' ')
)

const words = (title: string) => new Set((title.toLowerCase().match(/[a-z]{3,}/g) ?? []).filter((w) => !COMMON.has(w)))

/** The days most parks posted something new, at least four days apart. */
export function busiestDays(alerts: PostedAlert[], count = 5): BusyDay[] {
  const byDay = new Map<string, PostedAlert[]>()
  for (const a of alerts) {
    if (a.day <= PARTIAL_THROUGH) continue
    const list = byDay.get(a.day)
    if (list) list.push(a)
    else byDay.set(a.day, [a])
  }
  const ranked = [...byDay].map(([day, list]) => ({ day, list, parks: new Set(list.map((a) => a.parkCode)).size }))
  ranked.sort((a, b) => b.parks - a.parks || b.list.length - a.list.length || b.day.localeCompare(a.day))
  const picked: BusyDay[] = []
  for (const { day, list, parks } of ranked) {
    if (picked.length >= count) break
    if (picked.some((p) => Math.abs(noon(p.day) - noon(day)) < 4 * DAY)) continue
    picked.push({ day, alerts: list.length, parks, examples: examples(list) })
  }
  return picked
}

/** Alerts whose titles share the day's most common word, shortest first. */
function examples(list: PostedAlert[], count = 3): PostedAlert[] {
  const parksByWord = new Map<string, Set<string>>()
  for (const a of list) {
    for (const w of words(a.title)) parksByWord.set(w, (parksByWord.get(w) ?? new Set()).add(a.parkCode))
  }
  const [subject] = [...parksByWord].sort((a, b) => b[1].size - a[1].size || a[0].localeCompare(b[0]))[0] ?? ['']
  const ordered = [...list].sort(
    (a, b) =>
      Number(words(b.title).has(subject)) - Number(words(a.title).has(subject)) ||
      a.title.length - b.title.length ||
      a.title.localeCompare(b.title)
  )
  const out: PostedAlert[] = []
  for (const a of ordered) {
    if (out.length >= count) break
    if (out.some((e) => e.parkCode === a.parkCode || e.title.toLowerCase() === a.title.toLowerCase())) continue
    out.push(a)
  }
  return out
}

/** Fills for a scale from little (0) to most (4), and the text colour that reads on each. */
export const SHADES = [12, 28, 48, 76, 100].map((mix, i) => ({
  background: `color-mix(in oklab, var(--chart) ${mix}%, var(--paper))`,
  color: i >= 3 ? 'var(--chart-ink)' : 'var(--ink)',
}))

/** Upper bounds in days; the last bucket has none. */
export const AGE_BUCKETS = [
  { label: 'Under a week', below: 7 },
  { label: '1–4 weeks', below: 30 },
  { label: '1–3 months', below: 91 },
  { label: '3–6 months', below: 182 },
  { label: 'Over 6 months', below: Infinity },
]

export interface PostedAlertAge {
  parkCode: string
  parkName: string
  npsAlertId: string
  title: string
  category: string | null
  day: string
}

/** How long the alerts posted now have been up: counts per bucket, and the oldest ones. */
export function activeAges(alerts: AlertSummary[], now: string, oldest = 8) {
  const today = noon(dayKey(now))
  const active = alerts.filter((a) => a.isActive && categoryKey(a.category) !== 'other').map((a) => ({ a, day: posted(a) }))
  const empty = () => AGE_BUCKETS.map(() => 0)
  const all = empty()
  const byCategory = Object.fromEntries(CATEGORIES.map((c) => [c, empty()])) as Record<MainCategory, number[]>
  for (const { a, day } of active) {
    const age = (today - noon(day)) / DAY
    const i = AGE_BUCKETS.findIndex((b) => age < b.below)
    all[i]++
    byCategory[categoryKey(a.category) as MainCategory][i]++
  }
  return {
    total: active.length,
    all,
    byCategory,
    oldest: active
      .sort((x, y) => x.day.localeCompare(y.day) || x.a.title.localeCompare(y.a.title))
      .slice(0, oldest)
      .map(({ a, day }): PostedAlertAge => ({
        parkCode: a.parkCode,
        parkName: a.parkName,
        npsAlertId: a.npsAlertId,
        title: a.title,
        category: a.category,
        day,
      })),
  }
}

const Z_95 = 1.96

/** Where 95% of parks with n alerts would land if every park had the same share. */
export function expectedShare(share: number, n: number): { low: number; high: number } {
  const margin = Z_95 * Math.sqrt((share * (1 - share)) / n)
  return { low: Math.max(0, share - margin), high: Math.min(1, share + margin) }
}

/** Below this, a share says little and the estimate of chance is too rough. */
export const MIN_ALERTS = 10

export interface ParkShare {
  code: string
  name: string
  alerts: number
  severe: number
  share: number
  /** Outside what chance alone explains. */
  side: 'above' | 'below' | null
}

/** Each park's share of alerts that are closures or danger, against the share across all of them. */
export function parkShares(parks: ParkSummary[], minAlerts = MIN_ALERTS): { average: number; parks: ParkShare[] } {
  const kept = parks.filter((p) => p.recordedAlerts >= minAlerts)
  const alerts = kept.reduce((n, p) => n + p.recordedAlerts, 0)
  const average = alerts > 0 ? kept.reduce((n, p) => n + p.severeAlerts, 0) / alerts : 0
  return {
    average,
    parks: kept
      .map((p) => {
        const share = p.severeAlerts / p.recordedAlerts
        const { low, high } = expectedShare(average, p.recordedAlerts)
        return {
          code: p.code,
          name: p.name,
          alerts: p.recordedAlerts,
          severe: p.severeAlerts,
          share,
          side: share > high ? ('above' as const) : share < low ? ('below' as const) : null,
        }
      })
      .sort((a, b) => b.alerts - a.alerts || a.name.localeCompare(b.name)),
  }
}

/** The month (0 to 12, fractional) a yearly pattern centres on, treating December and January as neighbours. */
export function peakMonth(counts: number[]): number | null {
  let x = 0
  let y = 0
  let total = 0
  for (const [i, v] of counts.entries()) {
    const angle = (2 * Math.PI * (i + 0.5)) / 12
    x += v * Math.cos(angle)
    y += v * Math.sin(angle)
    total += v
  }
  if (total === 0) return null
  const angle = Math.atan2(y, x)
  return ((angle < 0 ? angle + 2 * Math.PI : angle) / (2 * Math.PI)) * 12
}
