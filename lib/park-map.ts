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

export type MapWindowKey = 'now' | 'd30' | 'm6' | 'yr1'

/** Compact [closure, danger, caution, info] alert counts. */
export type CatQuad = [number, number, number, number]

export interface HistoricalMapAlert extends MapAlertPreview {
  day: string
}

export interface HistoricalMapPark {
  code: string
  name: string
  x: number | null
  y: number | null
  states?: string
  systemWide?: boolean
  isNationalPark?: boolean
  windows: Record<MapWindowKey, CatQuad>
  /** Aligned with HistoricalParkMapDataset.months (YYYY-MM). */
  byMonth: CatQuad[]
  nowAlerts: HistoricalMapAlert[]
  histAlerts: HistoricalMapAlert[]
}

export interface HistoricalParkMapDataset {
  months: string[]
  parks: HistoricalMapPark[]
}

function emptyQuad(): CatQuad {
  return [0, 0, 0, 0]
}

function quadIndex(k: CategoryKey): number {
  if (k === 'closure') return 0
  if (k === 'danger') return 1
  if (k === 'caution') return 2
  return 3
}

function shiftDays(day: string, delta: number): string {
  const d = new Date(day + 'T12:00:00Z')
  d.setUTCDate(d.getUTCDate() + delta)
  return d.toISOString().slice(0, 10)
}

/**
 * Builds the multi-window historical map dataset (Now, 30d, 6m, 1 yr, plus
 * monthly buckets from RECORD_START_DAY through `now`) for the homepage atlas.
 */
export function historicalParkMapData(
  parks: ParkSummary[],
  alerts: AlertSummary[],
  locations: Map<string, LatLon | ParkGeo>,
  now: string,
  startDay: string,
  months: string[]
): HistoricalParkMapDataset {
  const today = now.slice(0, 10)
  const cutoff30 = shiftDays(today, -30)
  const cutoff180 = shiftDays(today, -180)
  const monthIdx = new Map(months.map((m, i) => [m, i]))

  const byPark = new Map<
    string,
    {
      windows: Record<MapWindowKey, CatQuad>
      byMonth: CatQuad[]
      nowAlerts: (HistoricalMapAlert & { seenAt: string })[]
      histAlerts: (HistoricalMapAlert & { seenAt: string })[]
    }
  >()

  const getBucket = (code: string) => {
    let b = byPark.get(code)
    if (!b) {
      b = {
        windows: { now: emptyQuad(), d30: emptyQuad(), m6: emptyQuad(), yr1: emptyQuad() },
        byMonth: months.map(() => emptyQuad()),
        nowAlerts: [],
        histAlerts: [],
      }
      byPark.set(code, b)
    }
    return b
  }

  for (const a of alerts) {
    const code = canonicalParkCode(a.parkCode)
    const k = categoryKey(a.category)
    const qi = quadIndex(k)
    const b = getBucket(code)

    const seenDay = a.firstSeenAt.slice(0, 10)
    const posted = a.firstNpsDate && a.firstNpsDate <= seenDay ? a.firstNpsDate : seenDay
    if (a.isActive) {
      b.windows.now[qi]++
      b.nowAlerts.push({ id: a.npsAlertId, title: a.title, category: k, day: posted, seenAt: a.latestSeenAt })
    }

    if (posted >= startDay && posted <= today) {
      b.windows.yr1[qi]++
      if (posted >= cutoff180) b.windows.m6[qi]++
      if (posted >= cutoff30) b.windows.d30[qi]++
      const mi = monthIdx.get(posted.slice(0, 7))
      if (mi !== undefined) b.byMonth[mi][qi]++
      b.histAlerts.push({ id: a.npsAlertId, title: a.title, category: k, day: posted, seenAt: a.latestSeenAt })
    }
  }

  const out: HistoricalMapPark[] = []
  for (const p of parks) {
    const code = canonicalParkCode(p.code)
    const b = byPark.get(code)
    if (!b) continue
    const hasAny =
      b.windows.now.some((n) => n > 0) ||
      b.windows.yr1.some((n) => n > 0)
    if (!hasAny) continue

    const systemWide = NON_GEOGRAPHIC_PARK_CODES.has(code)
    const loc = systemWide ? undefined : locations.get(code) ?? locations.get(p.code)
    const xy = loc ? projectPark(loc) : null
    const states: string | undefined =
      loc && 'states' in loc && typeof loc.states === 'string' && loc.states ? loc.states : undefined

    b.nowAlerts.sort((a, b2) => severityRank(a.category) - severityRank(b2.category) || b2.seenAt.localeCompare(a.seenAt))
    b.histAlerts.sort((a, b2) => b2.day.localeCompare(a.day) || severityRank(a.category) - severityRank(b2.category))

    out.push({
      code,
      name: p.name,
      x: xy ? xy[0] : null,
      y: xy ? xy[1] : null,
      ...(states ? { states } : {}),
      ...(systemWide ? { systemWide: true } : {}),
      ...(p.group === 'National Park' ? { isNationalPark: true } : {}),
      windows: b.windows,
      byMonth: b.byMonth,
      nowAlerts: b.nowAlerts.slice(0, 8).map(({ id, title, category, day }) => ({ id, title, category, day })),
      histAlerts: b.histAlerts.slice(0, 12).map(({ id, title, category, day }) => ({ id, title, category, day })),
    })
  }

  return { months, parks: out }
}
