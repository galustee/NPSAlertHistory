import { geoAlbersUsa } from 'd3-geo'
import { CATEGORY_ORDER, categoryKey, type CategoryKey } from '@/lib/categories'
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
  /** Most severe category posted now, in CATEGORY_ORDER. */
  worst: CategoryKey
}

/** Parks with alerts posted now, each with its most severe category. */
export function parkMapData(parks: ParkSummary[], alerts: AlertSummary[], locations: Map<string, LatLon>): MapPark[] {
  const worst = new Map<string, CategoryKey>()
  const rank = (k: CategoryKey) => {
    const i = CATEGORY_ORDER.indexOf(k)
    return i < 0 ? CATEGORY_ORDER.length : i
  }
  for (const a of alerts) {
    if (!a.isActive) continue
    const k = categoryKey(a.category)
    const prev = worst.get(a.parkCode)
    if (!prev || rank(k) < rank(prev)) worst.set(a.parkCode, k)
  }
  const out: MapPark[] = []
  for (const p of parks) {
    if (p.activeAlerts === 0) continue
    const loc = locations.get(p.code)
    out.push({ code: p.code, name: p.name, xy: loc ? projectPark(loc) : null, postedNow: p.activeAlerts, worst: worst.get(p.code) ?? 'other' })
  }
  return out
}
