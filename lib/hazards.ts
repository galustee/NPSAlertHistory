// The hazard calendar: how many new alerts each month mention a hazard,
// matched on the NPS wording of any version of the alert.

import type { AlertRecord } from '@/lib/alert-history'
import { firstNpsDay, postedDay, RECORD_START_DAY } from '@/lib/timeline'

export interface Hazard {
  label: string
  /** Phrase for /search, which matches title or text. */
  search: string
  pattern: RegExp
}

export const HAZARDS: Hazard[] = [
  { label: 'Snow', search: 'snow', pattern: /\bsnow(?!(?:mass|bird|berry|ball|drop)\b)/i },
  // Not the Ice Age National Scenic Trail.
  { label: 'Ice', search: 'ice', pattern: /\b(ice(?! age\b)|icy)\b/i },
  { label: 'Flooding', search: 'flood', pattern: /\bflood/i },
  { label: 'Fire', search: 'fire', pattern: /\b(wildfire|fire danger|fire restrictions?|burn ban|prescribed (?:fire|burn)|fire activity)\b/i },
  { label: 'Smoke', search: 'smoke', pattern: /\bsmoke\b/i },
  { label: 'Heat', search: 'heat', pattern: /\b(extreme heat|excessive heat|heat (?:advisory|warning)|high temperatures)\b/i },
  { label: 'Rockfall, landslide', search: 'rockfall', pattern: /\b(rock ?fall|rock ?slide|landslide|mudslide|debris flow)/i },
  {
    label: 'Storm, hurricane',
    search: 'storm',
    pattern: /\b(hurricane(?!\s+(?:ridge|hill|pass|creek|wash|deck|gap|trail|road|point)\b)|tropical storm|winter storm|storm damage)\b/i,
  },
  { label: 'Algal bloom', search: 'algae', pattern: /\b(algal|algae|cyanobacteria)\b/i },
  {
    label: 'Bears',
    search: 'bear',
    pattern:
      /\bbears?(?!\s+(?:lake|creek|valley|mountain|mtn|meadow|canyon|river|gulch|pass|island|rock|paw|trap|brook|pond|hollow|swamp|springs?|road|rd|trail|campground|beach|bluff|head|hill|knob|gap|peak|ridge|run|basin)\b)\b/i,
  },
  { label: 'Water system', search: 'water', pattern: /\b(boil water|water (?:outage|main|system|line|is not available|service)|no water)\b/i },
  { label: 'Construction', search: 'construction', pattern: /\bconstruction\b/i },
]

export interface HazardCalendar {
  /** 'YYYY-MM', oldest first. */
  months: string[]
  rows: { label: string; search: string; counts: number[]; total: number }[]
  /** New alerts per month, for context. */
  totals: number[]
}

/**
 * Count, for each hazard and month, the alerts posted that month whose
 * wording mentions it. Alerts posted before the record began are left out.
 */
export function hazardCalendar(records: AlertRecord[], months: string[]): HazardCalendar {
  const index = new Map(months.map((m, i) => [m, i]))
  const rows = HAZARDS.map((h) => ({ label: h.label, search: h.search, counts: months.map(() => 0), total: 0 }))
  const totals = months.map(() => 0)
  for (const r of records) {
    const day = postedDay(r.firstSeenAt, firstNpsDay(r))
    if (day < RECORD_START_DAY) continue
    const i = index.get(day.slice(0, 7))
    if (i === undefined) continue
    totals[i]++
    const text = r.versions.map((v) => `${v.title}\n${v.description}`).join('\n')
    for (const [k, row] of rows.entries()) {
      if (HAZARDS[k].pattern.test(text)) {
        row.counts[i]++
        row.total++
      }
    }
  }
  return { months, rows, totals }
}
