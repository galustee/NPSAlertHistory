import { RECORD_START_DAY } from '@/lib/timeline'

const isoDay = (d: Date) => d.toISOString().slice(0, 10)

function lastMondayOfMay(year: number): string {
  const d = new Date(Date.UTC(year, 4, 31))
  d.setUTCDate(31 - ((d.getUTCDay() + 6) % 7))
  return isoDay(d)
}

function firstMondayOfSep(year: number): string {
  const d = new Date(Date.UTC(year, 8, 1))
  d.setUTCDate(1 + ((8 - d.getUTCDay()) % 7))
  return isoDay(d)
}

/** Busy days worth looking up, each on its most recent date within the record. */
export function datePresets(today: string): { label: string; day: string }[] {
  const year = Number(today.slice(0, 4))
  const latest = (fn: (y: number) => string) => (fn(year) <= today ? fn(year) : fn(year - 1))
  return [
    { label: 'Memorial Day', day: latest(lastMondayOfMay) },
    { label: 'July 4', day: latest((y) => `${y}-07-04`) },
    { label: 'Labor Day', day: latest(firstMondayOfSep) },
    { label: '30 days ago', day: isoDay(new Date(Date.parse(today + 'T12:00:00Z') - 30 * 86_400_000)) },
  ].filter((p) => p.day >= RECORD_START_DAY)
}
