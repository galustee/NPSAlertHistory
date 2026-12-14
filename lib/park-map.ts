import { geoAlbersUsa } from 'd3-geo'
import { CATEGORY_ORDER, categoryKey, type CategoryKey } from '@/lib/categories'
import type { ParkGeo } from '@/lib/park-locations'
import { canonicalParkCode, NON_GEOGRAPHIC_PARK_CODES } from '@/lib/paths'
import type { AlertSummary, ParkSummary } from '@/lib/queries'

/** Matches public/maps/us-albers.svg (us-atlas states-albers-10m). */
export const MAP_WIDTH = 975
export const MAP_HEIGHT = 610
const projection = geoAlbersUsa().scale(1300).translate([MAP_WIDTH / 2, MAP_HEIGHT / 2])

/** Crowded Mid-Atlantic / DC–NYC corridor in Albers USA coordinates. */
export const MID_ATLANTIC_BOUNDS = { x: 785, y: 195, w: 105, h: 110 } as const

export type LatLon = { lat: number; lon: number }

/** Albers USA position, or null outside the lower 48, Alaska and Hawaii. */
export function projectPark({ lat, lon }: LatLon): [number, number] | null {
  const p = projection([lon, lat])
  return p ? [Math.round(p[0] * 10) / 10, Math.round(p[1] * 10) / 10] : null
}

export function isInMidAtlantic(xy: [number, number] | null): boolean {
  if (!xy) return false
  const [x, y] = xy
  return (
    x >= MID_ATLANTIC_BOUNDS.x &&
    x <= MID_ATLANTIC_BOUNDS.x + MID_ATLANTIC_BOUNDS.w &&
    y >= MID_ATLANTIC_BOUNDS.y &&
    y <= MID_ATLANTIC_BOUNDS.y + MID_ATLANTIC_BOUNDS.h
  )
}

export interface MapAlertPreview {
  id: string
  title: string
  category: CategoryKey
}

export interface MapPark {
  code: string
  name: string
  /** Map position; null for parks the map can't place (territories, no coordinates). */
  xy: [number, number] | null
  postedNow: number
  /** Most severe category posted now, in CATEGORY_ORDER. */
  worst: CategoryKey
  /** Count of active alerts per category for interactive filtering. */
  counts: Record<CategoryKey, number>
  /** Up to 4 active alerts (severity-sorted) for click/tap preview cards. */
  alerts: MapAlertPreview[]
  /** USPS state/territory code(s) when known. */
  states?: string
  /** True for non-geographic administrative units such as NPS Operations. */
  systemWide?: boolean
}

function severityRank(k: CategoryKey): number {
  const i = CATEGORY_ORDER.indexOf(k)
  return i < 0 ? CATEGORY_ORDER.length : i
}

/** Parks with alerts posted now, each with category breakdown and alert previews. */
export function parkMapData(
  parks: ParkSummary[],
  alerts: AlertSummary[],
  locations: Map<string, LatLon | ParkGeo>
): MapPark[] {
  const worst = new Map<string, CategoryKey>()
  const countsByPark = new Map<string, Record<CategoryKey, number>>()
  const alertsByPark = new Map<string, { id: string; title: string; category: CategoryKey; seenAt: string }[]>()

  for (const a of alerts) {
    if (!a.isActive) continue
    const code = canonicalParkCode(a.parkCode)
    const k = categoryKey(a.category)
    const prev = worst.get(code)
    if (!prev || severityRank(k) < severityRank(prev)) worst.set(code, k)

    const counts = countsByPark.get(code) ?? { closure: 0, danger: 0, caution: 0, info: 0, other: 0 }
    counts[k]++
    countsByPark.set(code, counts)

    const list = alertsByPark.get(code) ?? []
    list.push({ id: a.npsAlertId, title: a.title, category: k, seenAt: a.latestSeenAt })
    alertsByPark.set(code, list)
  }

  const out: MapPark[] = []
  for (const p of parks) {
    if (p.activeAlerts === 0) continue
    const code = canonicalParkCode(p.code)
    const systemWide = NON_GEOGRAPHIC_PARK_CODES.has(code)
    const loc = systemWide ? undefined : locations.get(code) ?? locations.get(p.code)
    const states: string | undefined =
      loc && 'states' in loc && typeof loc.states === 'string' && loc.states ? loc.states : undefined
    const rawAlerts = alertsByPark.get(code) ?? []
    rawAlerts.sort((a, b) => severityRank(a.category) - severityRank(b.category) || b.seenAt.localeCompare(a.seenAt))

    out.push({
      code,
      name: p.name,
      xy: loc ? projectPark(loc) : null,
      postedNow: p.activeAlerts,
      worst: worst.get(code) ?? 'other',
      counts: countsByPark.get(code) ?? { closure: 0, danger: 0, caution: 0, info: 0, other: 0 },
      alerts: rawAlerts.slice(0, 4).map(({ id, title, category }) => ({ id, title, category })),
      ...(states ? { states } : {}),
      ...(systemWide ? { systemWide: true } : {}),
    })
  }
  return out
}
