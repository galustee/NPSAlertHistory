import { getSiteIndex } from '@/lib/queries'
import { alertAgeDistribution, busiestParks, mostEditedGroups, staleness, toCsv, versionHistogram, weeklyActivity } from '@/lib/insights'
import { CATEGORY_ORDER } from '@/lib/categories'
import { CATEGORY_NAMES } from '@/lib/filters'
import { alertPath } from '@/lib/paths'
import { SITE_URL } from '@/lib/site'
import { getParkGeo, getParkLocations } from '@/lib/park-locations'
import { parkMapData } from '@/lib/park-map'

export const INSIGHT_FILES = ['alerts-by-week', 'hazards-by-month', 'versions-per-alert', 'most-edited', 'parks', 'posted-now-by-park'] as const
export type InsightFile = (typeof INSIGHT_FILES)[number]

export async function getInsights(now: string) {
  const [index, locations] = await Promise.all([getSiteIndex(), getParkGeo()])
  const { alerts, parks } = index
  return {
    map: locations.size > 0 ? parkMapData(parks, alerts, locations) : null,
    weekly: weeklyActivity(alerts, now),
    hazards: index.hazards,
    histogram: versionHistogram(alerts),
    edited: mostEditedGroups(alerts, 10),
    busiest: busiestParks(alerts, parks, 10),
    stale: staleness(alerts, now),
    ageBuckets: alertAgeDistribution(alerts, now),
    totalAlerts: alerts.length,
  }
}

export async function insightCsv(name: InsightFile, now: string): Promise<string> {
  const index = await getSiteIndex()
  const { alerts, parks } = index
  const url = (code: string, id: string) => SITE_URL + alertPath(code, id)
  const keys = CATEGORY_ORDER.filter((k) => k !== 'other') as (keyof typeof CATEGORY_NAMES)[]
  switch (name) {
    case 'alerts-by-week': {
      const w = weeklyActivity(alerts, now)
      return toCsv(
        ['week_start', 'new_alerts', 'edits', ...keys.map((k) => `new_${k}`)],
        w.weeks.map((wk, i) => [wk, w.posted[i], w.edits[i], ...keys.map((k) => w.byCategory[k][i])])
      )
    }
    case 'hazards-by-month': {
      const h = index.hazards
      return toCsv(['month', 'new_alerts', ...h.rows.map((r) => r.label)], h.months.map((m, i) => [m, h.totals[i], ...h.rows.map((r) => r.counts[i])]))
    }
    case 'versions-per-alert':
      return toCsv(['versions', 'alerts'], versionHistogram(alerts).map((b) => [b.label, b.alerts]))
    case 'most-edited':
      return toCsv(
        ['park_code', 'park_name', 'title_stem', 'alerts', 'versions', 'top_alert_url'],
        mostEditedGroups(alerts, 200).map((g) => [g.parkCode, g.parkName, g.stem, g.alerts, g.versions, url(g.parkCode, g.top.npsAlertId)])
      )
    case 'parks':
      return toCsv(
        ['park_code', 'park_name', 'alerts', 'versions', 'versions_per_alert', 'posted_now'],
        busiestParks(alerts, parks, 10_000).map((p) => [p.code, p.name, p.alerts, p.versions, (p.versions / p.alerts).toFixed(2), p.current])
      )
    case 'posted-now-by-park': {
      const locations = await getParkLocations()
      return toCsv(
        ['park_code', 'park_name', 'posted_now', 'most_severe', 'on_map'],
        parkMapData(parks, alerts, locations).map((p) => [p.code, p.name, p.postedNow, p.worst, p.xy !== null])
      )
    }
  }
}
