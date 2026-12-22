// Data for the year chart: every alert posted, by day and by cause.

import { CAUSES, isHolidayNotice, type CauseKey } from '@/lib/causes'
import type { AlertSummary } from '@/lib/queries'
import { FULL_COPY_DAY, RECORD_START_DAY } from '@/lib/timeline'

/** Stacking order from the baseline up. Grey sits on top so the coloured part always starts at zero. */
export const STACK: CauseKey[] = [...CAUSES.map((c) => c.key), 'other']

export interface YearCallout {
  /** Index into `days`. */
  i: number
  total: number
  /** "Jan 24" */
  date: string
  /** What most of that day's alerts were about: "snow and ice". */
  about: string
}

export interface YearData {
  /** Every calendar day shown, oldest first, as YYYY-MM-DD. */
  days: string[]
  /** counts[day][cause], in STACK order. */
  counts: number[][]
  total: number
  callouts: YearCallout[]
  /** The first full copy of the feed, tall because it swept up a backlog and not because of anything in the parks. */
  firstCopy: { i: number; total: number; date: string } | null
}

const MAX_DAYS = 366
const CALLOUT_MIN = 15
const CALLOUT_GAP_DAYS = 28
const MAX_CALLOUTS = 6

export function shiftDay(day: string, by: number): string {
  const d = new Date(day + 'T12:00:00Z')
  d.setUTCDate(d.getUTCDate() + by)
  return d.toISOString().slice(0, 10)
}

/** Alerts posted inside the record, in the order the chart stacks them. */
export function postedByDay(alerts: AlertSummary[]): Map<string, AlertSummary[]> {
  const out = new Map<string, AlertSummary[]>()
  for (const a of alerts) {
    if (a.postedDay < RECORD_START_DAY) continue
    const list = out.get(a.postedDay)
    if (list) list.push(a)
    else out.set(a.postedDay, [a])
  }
  for (const list of out.values()) {
    list.sort(
      (a, b) =>
        STACK.indexOf(a.cause) - STACK.indexOf(b.cause) ||
        a.firstSeenAt.localeCompare(b.firstSeenAt) ||
        a.npsAlertId.localeCompare(b.npsAlertId)
    )
  }
  return out
}

function shortDate(day: string): string {
  return new Date(day + 'T12:00:00Z').toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' })
}

/** What at least four in ten of a day's alerts were about, or null when no one thing explains the day. */
function mainReason(alerts: AlertSummary[]): string | null {
  const need = alerts.length * 0.4
  const options = CAUSES.map((c) => ({ about: c.noun, n: alerts.filter((a) => a.cause === c.key).length }))
  options.push({ about: 'holiday closures', n: alerts.filter((a) => isHolidayNotice(a.title)).length })
  const best = options.reduce((x, y) => (y.n > x.n ? y : x))
  return best.n > 0 && best.n >= need ? best.about : null
}

export function yearData(alerts: AlertSummary[], today: string): YearData {
  const byDay = postedByDay(alerts)
  const oldest = shiftDay(today, -(MAX_DAYS - 1))
  const days: string[] = []
  for (let d = oldest > RECORD_START_DAY ? oldest : RECORD_START_DAY; d <= today; d = shiftDay(d, 1)) days.push(d)

  const counts = days.map((d) => {
    const list = byDay.get(d) ?? []
    return STACK.map((k) => list.filter((a) => a.cause === k).length)
  })

  const callouts: YearCallout[] = []
  const busiest = days
    .map((day, i) => ({ day, i, total: byDay.get(day)?.length ?? 0 }))
    .filter((d) => d.total >= CALLOUT_MIN && d.day > FULL_COPY_DAY)
    .sort((a, b) => b.total - a.total || a.i - b.i)
  for (const d of busiest) {
    if (callouts.length >= MAX_CALLOUTS) break
    if (callouts.some((c) => Math.abs(c.i - d.i) < CALLOUT_GAP_DAYS)) continue
    const about = mainReason(byDay.get(d.day)!)
    if (about) callouts.push({ i: d.i, total: d.total, date: shortDate(d.day), about })
  }

  const copied = days.indexOf(FULL_COPY_DAY)
  const copiedTotal = byDay.get(FULL_COPY_DAY)?.length ?? 0
  const firstCopy =
    copied >= 0 && copiedTotal >= CALLOUT_MIN ? { i: copied, total: copiedTotal, date: shortDate(FULL_COPY_DAY) } : null

  return {
    days,
    counts,
    total: counts.reduce((n, c) => n + c.reduce((x, y) => x + y, 0), 0),
    callouts: callouts.sort((a, b) => a.i - b.i),
    firstCopy,
  }
}

/** The squares' own text, fetched when someone points at the chart: [park, title] per alert, in stack order. */
export type YearTitles = Record<string, [string, string][]>
