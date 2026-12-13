import { geoAlbersUsa } from 'd3-geo'
import { RECORD_START_DAY } from '@/lib/timeline'
import { dayKey } from '@/lib/time'
import type { AlertSummary, ParkSummary } from '@/lib/queries'

/** Matches public/maps/us-albers.svg (us-atlas states-albers-10m). */
export const MAP_WIDTH = 975
export const MAP_HEIGHT = 610
const projection = geoAlbersUsa().scale(1300).translate([MAP_WIDTH / 2, MAP_HEIGHT / 2])

export type LatLon = { lat: number; lon: number }

/** Albers USA position, or null outside the lower 48, Alaska and Hawaii. */
export function projectPark({ lat, lon }: LatLon): [number, number] | null {
  const p = projection([lon, lat])
  return p ? [Math.round(p[0] * 10) / 10, Math.round(p[1] * 10) / 10] : null
}

export interface MapPark {
  code: string
  name: string
  /** Map position; null for parks the map can't place (territories, no coordinates). */
  xy: [number, number] | null
  postedNow: number
  /** New alerts first seen in each month of `months`. */
  newByMonth: number[]
}

export interface ParkMapData {
  /** 'YYYY-MM', oldest first. */
  months: string[]
  parks: MapPark[]
}

/**
 * Per park: alerts posted now, and new alerts per month by first-seen date.
 * Alerts already posted when the record began are left out of the monthly
 * counts, since they were not new then. Parks with no alerts are dropped.
 */
export function parkMapData(
  parks: ParkSummary[],
  alerts: AlertSummary[],
  locations: Map<string, LatLon>,
  now: string
): ParkMapData {
  const months = monthsBetween(RECORD_START_DAY.slice(0, 7), dayKey(now).slice(0, 7))
  const index = new Map(months.map((m, i) => [m, i]))
  const byPark = new Map<string, number[]>()
  for (const a of alerts) {
    const day = dayKey(a.firstSeenAt)
    if (day <= RECORD_START_DAY) continue
    const i = index.get(day.slice(0, 7))
    if (i === undefined) continue
    const counts = byPark.get(a.parkCode) ?? months.map(() => 0)
    counts[i]++
    byPark.set(a.parkCode, counts)
  }

  const out: MapPark[] = []
  for (const p of parks) {
    const newByMonth = byPark.get(p.code) ?? months.map(() => 0)
    if (p.activeAlerts === 0 && newByMonth.every((n) => n === 0)) continue
    const loc = locations.get(p.code)
    out.push({ code: p.code, name: p.name, xy: loc ? projectPark(loc) : null, postedNow: p.activeAlerts, newByMonth })
  }
  return { months, parks: out }
}

export function monthsBetween(from: string, to: string): string[] {
  const out: string[] = []
  let [y, m] = from.split('-').map(Number)
  const [ty, tm] = to.split('-').map(Number)
  while (y < ty || (y === ty && m <= tm)) {
    out.push(`${y}-${String(m).padStart(2, '0')}`)
    m++
    if (m > 12) {
      m = 1
      y++
    }
  }
  return out
}
