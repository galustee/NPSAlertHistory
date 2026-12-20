import { getPollRunCoverage, getSiteIndex } from '@/lib/queries'
import { mostEditedGroups, staleness } from '@/lib/insights'
import { computeParkBehavior, computeSystemPulse } from '@/lib/analytics'
import { categoryKey } from '@/lib/categories'
import { dailyCoverageSeries, summarizeMonthlyCoverage } from '@/lib/coverage'
import {
  computeActiveAgePoints,
  computeExactSurvivalCurves,
  computeLatSeasonalityFromHazardGeo,
  computePostedSeries,
  EXPLORER_CATS,
  type PostedAlertTuple,
  type PostedExplorerData,
  type PostedParkRef,
} from '@/lib/data-science'
import { compactAlertId, NON_GEOGRAPHIC_PARK_CODES } from '@/lib/paths'
import { getParkGeo } from '@/lib/park-locations'
import { projectPark } from '@/lib/park-map'
import { dayKey } from '@/lib/time'
import { postedDay, RECORD_START_DAY } from '@/lib/timeline'

export interface MappedHazardPark {
  code: string
  name: string
  total: number
  byMonth: number[]
  x: number | null
  y: number | null
  states?: string
}

export interface MappedHazardAtlas {
  months: string[]
  totals: number[]
  rows: {
    label: string
    search: string
    totalAlerts: number
    totalParks: number
    byMonth: number[]
    parks: MappedHazardPark[]
  }[]
}

export async function getTrendsData(now: string) {
  const [index, geo, pollRunMap] = await Promise.all([getSiteIndex(), getParkGeo(), getPollRunCoverage()])
  const { alerts, parks, hazardGeo, transitions, volatileAlerts } = index

  const hazardAtlas: MappedHazardAtlas = {
    months: hazardGeo.months,
    totals: hazardGeo.totals,
    rows: hazardGeo.rows.map((row) => ({
      label: row.label,
      search: row.search,
      totalAlerts: row.totalAlerts,
      totalParks: row.totalParks,
      byMonth: row.byMonth,
      parks: row.parks.map((p) => {
        const loc = NON_GEOGRAPHIC_PARK_CODES.has(p.code) ? undefined : geo.get(p.code)
        const xy = loc ? projectPark(loc) : null
        return {
          code: p.code,
          name: p.name,
          total: p.total,
          byMonth: p.byMonth,
          x: xy ? xy[0] : null,
          y: xy ? xy[1] : null,
          ...(loc?.states ? { states: loc.states } : {}),
        }
      }),
    })),
  }

  const latByCode = new Map<string, number>()
  const allParkCoords: { code: string; x: number; y: number }[] = []
  const seenCoords = new Set<string>()
  for (const [code, loc] of geo) {
    if (NON_GEOGRAPHIC_PARK_CODES.has(code)) continue
    if (Number.isFinite(loc.lat)) latByCode.set(code, loc.lat)
    if (!seenCoords.has(code)) {
      const xy = projectPark(loc)
      if (xy) {
        allParkCoords.push({ code, x: xy[0], y: xy[1] })
        seenCoords.add(code)
      }
    }
  }
  const allGeoParkCodes = parks
    .filter((p) => !NON_GEOGRAPHIC_PARK_CODES.has(p.code))
    .map((p) => p.code)

  const endDay = dayKey(now)
  const extraCounts = new Map(Object.entries(pollRunMap))
  const coverage = dailyCoverageSeries(RECORD_START_DAY, endDay, undefined, extraCounts)
  const monthlyCoverage = summarizeMonthlyCoverage(coverage)

  // Compact client cross-filter index: only alerts posted since RECORD_START_DAY.
  const explorerParkIdx = new Map<string, number>()
  const explorerParks: PostedParkRef[] = []
  const explorerItems: PostedAlertTuple[] = []
  const catIdxMap = new Map<string, number>(EXPLORER_CATS.map((c, i) => [c, i]))
  for (const a of alerts) {
    const pDay = postedDay(a.firstSeenAt, a.firstNpsDate)
    if (pDay < RECORD_START_DAY || pDay > endDay) continue
    const cat = categoryKey(a.category)
    const cIdx = catIdxMap.get(cat)
    if (cIdx === undefined) continue
    let pIdx = explorerParkIdx.get(a.parkCode)
    if (pIdx === undefined) {
      const loc = NON_GEOGRAPHIC_PARK_CODES.has(a.parkCode) ? undefined : geo.get(a.parkCode)
      const xy = loc ? projectPark(loc) : null
      pIdx = explorerParks.length
      explorerParkIdx.set(a.parkCode, pIdx)
      explorerParks.push({
        code: a.parkCode,
        name: a.parkName,
        x: xy ? Math.round(xy[0] * 10) / 10 : null,
        y: xy ? Math.round(xy[1] * 10) / 10 : null,
        ...(loc?.states ? { states: loc.states } : {}),
      })
    }
    explorerItems.push([pIdx, compactAlertId(a.npsAlertId), pDay, cIdx, a.versionCount, a.title])
  }
  const postedExplorer: PostedExplorerData = { parks: explorerParks, items: explorerItems }

  return {
    hazardAtlas,
    allParkCoords,
    latSeasonality: computeLatSeasonalityFromHazardGeo(hazardGeo, allGeoParkCodes, latByCode),
    posted: computePostedSeries(alerts, now),
    postedExplorer,
    survival: computeExactSurvivalCurves(alerts, now),
    ageSummary: computeActiveAgePoints(alerts, now),
    coverage,
    monthlyCoverage,
    pulse: computeSystemPulse(alerts, now),
    behavior: computeParkBehavior(alerts, parks, now, NON_GEOGRAPHIC_PARK_CODES),
    transitions,
    volatileAlerts,
    edited: mostEditedGroups(alerts, 12),
    stale: staleness(alerts, now),
    totalAlerts: alerts.length,
    totalParks: parks.length,
    activeParksThisYear: new Set(
      alerts.filter((a) => !NON_GEOGRAPHIC_PARK_CODES.has(a.parkCode)).map((a) => a.parkCode)
    ).size,
  }
}
