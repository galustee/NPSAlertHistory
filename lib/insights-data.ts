import { getSiteIndex } from '@/lib/queries'
import { alertAgeDistribution, mostEditedGroups, staleness } from '@/lib/insights'
import { computeParkBehavior, computeSystemPulse } from '@/lib/analytics'
import { NON_GEOGRAPHIC_PARK_CODES } from '@/lib/paths'
import { getParkGeo } from '@/lib/park-locations'
import { projectPark } from '@/lib/park-map'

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
  const [index, geo] = await Promise.all([getSiteIndex(), getParkGeo()])
  const { alerts, parks, hazardGeo, transitions } = index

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

  return {
    hazardAtlas,
    pulse: computeSystemPulse(alerts, now),
    behavior: computeParkBehavior(alerts, parks, now, NON_GEOGRAPHIC_PARK_CODES),
    transitions,
    edited: mostEditedGroups(alerts, 12),
    stale: staleness(alerts, now),
    ageBuckets: alertAgeDistribution(alerts, now),
    totalAlerts: alerts.length,
    totalParks: parks.length,
  }
}
