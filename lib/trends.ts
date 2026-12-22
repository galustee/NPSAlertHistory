// What the Trends page shows, worked out from the site index.

import { CAUSES, type CauseKey } from '@/lib/causes'
import { projectPark, type LatLon } from '@/lib/park-map'
import type { AlertSummary, RewordedAlert } from '@/lib/queries'
import { dayKey } from '@/lib/time'
import { RECORD_START_DAY } from '@/lib/timeline'

/** Alerts still up today, longest-posted first. The date is NPS's own, so it can predate the record. */
export function oldestPosted(alerts: AlertSummary[], n = 14): AlertSummary[] {
  return alerts
    .filter((a) => a.isActive)
    .sort((a, b) => a.postedDay.localeCompare(b.postedDay) || a.title.localeCompare(b.title))
    .slice(0, n)
}

export interface TitleChange {
  day: string
  title: string
}

/** The headline an alert carried over time, one entry each time it changed, with any lead-in they all share split off. */
export function headlines(alert: RewordedAlert): { shared: string; changes: TitleChange[] } {
  const changes: TitleChange[] = []
  for (const w of alert.wordings) {
    if (changes[changes.length - 1]?.title !== w.title) changes.push({ day: dayKey(w.seenAt), title: w.title })
  }
  const shared = sharedLead(changes.map((c) => c.title))
  return { shared, changes: changes.map((c) => ({ ...c, title: c.title.slice(shared.length) || c.title })) }
}

/** Common opening words, such as "Paradise Road Status: ", cut at a word boundary. */
export function sharedLead(titles: string[]): string {
  if (titles.length < 2) return ''
  let p = titles[0]
  for (const t of titles) while (!t.startsWith(p)) p = p.slice(0, -1)
  return p.match(/^.*[\s:]/)?.[0] ?? ''
}

export const SEASONS = [
  { label: 'Winter', months: [12, 1, 2] },
  { label: 'Spring', months: [3, 4, 5] },
  { label: 'Summer', months: [6, 7, 8] },
  { label: 'Fall', months: [9, 10, 11] },
] as const

export interface SeasonMap {
  /** Alerts posted, including parks the map can't place. */
  total: number
  /** Map position and number of alerts, one per park. */
  dots: { xy: [number, number]; n: number }[]
}

/** maps[cause][season], in the order of CAUSES and SEASONS. */
export function seasonMaps(alerts: AlertSummary[], geo: Map<string, LatLon>): { cause: Exclude<CauseKey, 'other'>; maps: SeasonMap[] }[] {
  const inRecord = alerts.filter((a) => a.postedDay >= RECORD_START_DAY)
  return CAUSES.map((c) => ({
    cause: c.key,
    maps: SEASONS.map((s) => {
      const months: readonly number[] = s.months
      const here = inRecord.filter((a) => a.cause === c.key && months.includes(Number(a.postedDay.slice(5, 7))))
      const perPark = new Map<string, number>()
      for (const a of here) perPark.set(a.parkCode, (perPark.get(a.parkCode) ?? 0) + 1)
      const dots = [...perPark].flatMap(([code, n]) => {
        const at = geo.get(code)
        const xy = at && projectPark(at)
        return xy ? [{ xy, n }] : []
      })
      return { total: here.length, dots: dots.sort((a, b) => b.n - a.n) }
    }),
  }))
}
