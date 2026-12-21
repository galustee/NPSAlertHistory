// One-sentence findings that title the Trends charts. Each is computed from the
// data the chart draws, so a title can never disagree with its chart. A finding
// is null when the data does not support one, and the caller falls back to a
// plain label.

import type { DailyPulseCell, ParkBehaviorPoint } from '@/lib/analytics'
import type { ActiveAgePoint } from '@/lib/data-science'
import { formatDayKey } from '@/lib/time'

const SIX_MONTHS_DAYS = 180
const DAY_MS = 86_400_000

const SEASONS = [
  { name: 'winter', months: ['12', '01', '02'] },
  { name: 'spring', months: ['03', '04', '05'] },
  { name: 'summer', months: ['06', '07', '08'] },
  { name: 'fall', months: ['09', '10', '11'] },
] as const

type SeasonName = (typeof SEASONS)[number]['name']

/** Weather topics named in the season title, in the order they are mapped. */
export const SEASON_TOPICS = ['Snow', 'Ice', 'Flooding', 'Fire', 'Smoke', 'Heat']

const fmt = (n: number) => n.toLocaleString('en-US')

/** "January 24, 2026" for a day key. */
export function longDate(day: string): string {
  return formatDayKey(day).replace(/^\w+, /, '')
}

function joinWords(words: string[]): string {
  if (words.length <= 1) return words[0] ?? ''
  return `${words.slice(0, -1).join(', ')} and ${words[words.length - 1]}`
}

export function busiestDayFinding(days: DailyPulseCell[]): string | null {
  let best: DailyPulseCell | null = null
  for (const d of days) if (d.total > 0 && (!best || d.total > best.total)) best = d
  if (!best || best.parks < 2) return null
  return `The busiest day was ${longDate(best.day)}, when ${fmt(best.parks)} parks posted ${fmt(best.total)} alerts`
}

export function activeAgeFinding(all: ActiveAgePoint[]): string | null {
  // The chart leaves out uncategorised alerts, so the title does too.
  const points = all.filter((p) => p.category !== 'other')
  if (points.length === 0) return null
  const old = points.filter((p) => p.daysLive >= SIX_MONTHS_DAYS).length
  if (old === 0) return null
  return `${Math.round((old / points.length) * 100)}% of the alerts posted now have been up for more than six months`
}

/** The day an alert was already up by, from its age. Older NPS dates are last edits, so it may have been up longer. */
export function upSince(daysLive: number, now: string): string {
  return longDate(new Date(Date.parse(now) - daysLive * DAY_MS).toISOString().slice(0, 10))
}

/** The season with the most alerts for one topic, or null when no season leads. */
export function peakSeason(months: string[], byMonth: number[]): SeasonName | null {
  const totals = SEASONS.map((s) => ({
    name: s.name,
    n: byMonth.reduce((sum, v, i) => sum + ((s.months as readonly string[]).includes(months[i]?.slice(5, 7)) ? v : 0), 0),
  })).sort((a, b) => b.n - a.n)
  if (totals[0].n === 0 || totals[0].n === totals[1].n) return null
  return totals[0].name
}

export function seasonFinding(months: string[], rows: { label: string; byMonth: number[] }[]): string | null {
  const bySeason = new Map<SeasonName, string[]>()
  for (const topic of SEASON_TOPICS) {
    const row = rows.find((r) => r.label === topic)
    const season = row ? peakSeason(months, row.byMonth) : null
    if (!season) continue
    bySeason.set(season, [...(bySeason.get(season) ?? []), topic.toLowerCase()])
  }
  const parts = SEASONS.filter((s) => bySeason.has(s.name)).map((s) => ({
    topics: joinWords(bySeason.get(s.name)!),
    season: s.name,
  }))
  // One season for everything is a short record talking, not a pattern.
  if (parts.length < 2) return null
  const [first, ...rest] = parts
  const sentence = [`${first.topics} alerts peak in ${first.season}`, ...rest.map((p) => `${p.topics} in ${p.season}`)].join(
    '; '
  )
  return sentence[0].toUpperCase() + sentence.slice(1)
}

export function parkShareFinding(
  points: ParkBehaviorPoint[],
  meanShare: number,
  statusByCode: Record<string, 'above' | 'within' | 'below'>
): string | null {
  const top = points
    .filter((p) => statusByCode[p.code] === 'above')
    .sort((a, b) => b.severeAlerts - a.severeAlerts || b.severeShare - a.severeShare)[0]
  if (!top) return null
  const name = top.name.replace(/\s+National\s+Park$/i, '')
  return `${Math.round(top.severeShare * 100)}% of ${name} alerts are closures or danger warnings, against ${Math.round(meanShare * 100)}% across all parks`
}
