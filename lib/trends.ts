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

/** The headline an alert carried over time, one entry each time it changed, without the lead-in most of them open with. */
export function headlines(alert: RewordedAlert): { lead: string | null; changes: TitleChange[] } {
  const changes: TitleChange[] = []
  for (const w of alert.wordings) {
    if (changes[changes.length - 1]?.title !== w.title) changes.push({ day: dayKey(w.seenAt), title: w.title })
  }
  const lead = usualLead(changes.map((c) => c.title))
  if (!lead) return { lead, changes }
  return {
    lead,
    changes: changes.map((c) => (c.title.startsWith(`${lead}: `) ? { ...c, title: c.title.slice(lead.length + 2) } : c)),
  }
}

/** The words before the colon in "Paradise Road Status: Gate closed", if at least half the titles share them. */
function usualLead(titles: string[]): string | null {
  const count = new Map<string, number>()
  for (const t of titles) {
    const lead = t.match(/^([^:]+): /)?.[1]
    if (lead) count.set(lead, (count.get(lead) ?? 0) + 1)
  }
  const [best] = [...count].sort((a, b) => b[1] - a[1])
  return best && titles.length > 1 && best[1] >= titles.length / 2 ? best[0] : null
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
