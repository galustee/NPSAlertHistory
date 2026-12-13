import { getSiteIndex } from '@/lib/queries'
import { busiestParks, longestRunning, mostEdited, toCsv, weeklyNew } from '@/lib/insights'
import { CATEGORY_ORDER } from '@/lib/categories'
import { CATEGORY_NAMES } from '@/lib/filters'
import { alertPath } from '@/lib/paths'
import { SITE_URL } from '@/lib/site'
import { getParkLocations } from '@/lib/park-locations'
import { parkMapData } from '@/lib/park-map'

export const INSIGHT_FILES = ['new-alerts-by-week', 'longest-posted', 'most-edited', 'busiest-parks'] as const
export type InsightFile = (typeof INSIGHT_FILES)[number]

export async function getInsights(now: string) {
  const [{ alerts, parks }, locations] = await Promise.all([getSiteIndex(), getParkLocations()])
  return {
    map: locations.size > 0 ? parkMapData(parks, alerts, locations, now) : null,
    weekly: weeklyNew(alerts, now),
    longest: longestRunning(alerts, 10),
    edited: mostEdited(alerts, 10),
    busiest: busiestParks(alerts, parks, 10),
  }
}

export async function insightCsv(name: InsightFile, now: string): Promise<string> {
  const { alerts, parks } = await getSiteIndex()
  const url = (code: string, id: string) => SITE_URL + alertPath(code, id)
  switch (name) {
    case 'new-alerts-by-week': {
      const w = weeklyNew(alerts, now)
      const keys = CATEGORY_ORDER.filter((k) => k !== 'other') as (keyof typeof CATEGORY_NAMES)[]
      return toCsv(['week_start', ...keys.map((k) => CATEGORY_NAMES[k])], w.weeks.map((wk, i) => [wk, ...keys.map((k) => w.counts[k][i])]))
    }
    case 'longest-posted':
      return toCsv(
        ['park_code', 'park_name', 'title', 'category', 'first_seen_at', 'versions', 'url'],
        longestRunning(alerts, 100).map((a) => [a.parkCode, a.parkName, a.title, a.category, a.firstSeenAt, a.versionCount, url(a.parkCode, a.npsAlertId)])
      )
    case 'most-edited':
      return toCsv(
        ['park_code', 'park_name', 'title', 'category', 'versions', 'posted_now', 'url'],
        mostEdited(alerts, 100).map((a) => [a.parkCode, a.parkName, a.title, a.category, a.versionCount, a.isActive, url(a.parkCode, a.npsAlertId)])
      )
    case 'busiest-parks':
      return toCsv(
        ['park_code', 'park_name', 'alerts', 'versions', 'posted_now'],
        busiestParks(alerts, parks, 1000).map((p) => [p.code, p.name, p.alerts, p.versions, p.current])
      )
  }
}
