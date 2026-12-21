import type { Metadata } from 'next'
import TitleBand from '@/app/components/TitleBand'
import HomeDashboard, { type DispatchItem, type HomeTopicItem } from '@/app/components/HomeDashboard'
import type { HomeTimelineAlert, HomeTimelinePark } from '@/app/components/HomeTimelinePreview'
import { getChanges, getSiteIndex, type ChangeWithPark } from '@/lib/queries'
import { categoryKey } from '@/lib/categories'
import { getParkGeo } from '@/lib/park-locations'
import { historicalParkMapData, projectPark } from '@/lib/park-map'
import { alertPath, compactAlertId, NON_GEOGRAPHIC_PARK_CODES } from '@/lib/paths'
import { dayKey, formatClock, formatInstantDay } from '@/lib/time'
import { monthsBetween, postedBeforeRecord, RECORD_START_DAY } from '@/lib/timeline'

// Rendered per request; data comes from the five-minute cache in lib/queries.ts.
export const dynamic = 'force-dynamic'

export const metadata: Metadata = { alternates: { canonical: '/' } }

const fmt = (n: number) => n.toLocaleString('en-US')

function groupRecentAlerts(changes: ChangeWithPark[]): DispatchItem[] {
  const seen = new Map<string, { primary: ChangeWithPark; parks: { code: string; name: string }[] }>()
  const order: string[] = []

  for (const c of changes) {
    if (c.kind !== 'posted') continue
    // Collapse simultaneous identical cross-park alerts within the same hour bucket
    const hourKey = c.row.fetched_at.slice(0, 13)
    const key = `${hourKey}|${c.row.category ?? ''}|${c.row.title}|${c.row.description ?? ''}`
    const existing = seen.get(key)
    if (existing) {
      if (!existing.parks.some((p) => p.code === c.park.code)) {
        existing.parks.push({ code: c.park.code, name: c.park.name })
      }
    } else {
      seen.set(key, { primary: c, parks: [{ code: c.park.code, name: c.park.name }] })
      order.push(key)
    }
  }

  const nowDay = dayKey(new Date())

  return order.map((key) => {
    const { primary: c, parks } = seen.get(key)!
    const desc = (c.row.description ?? '').trim()
    const excerptText = desc ? (desc.length > 140 ? desc.slice(0, 139).trimEnd() + '…' : desc) : null

    const itemDay = dayKey(c.row.fetched_at)
    const timeLabel = itemDay === nowDay ? formatClock(c.row.fetched_at) : formatInstantDay(c.row.fetched_at)

    return {
      id: c.row.id,
      href: alertPath(c.park.code, c.row.nps_alert_id, c.row.title),
      parks,
      title: c.row.title,
      category: c.row.category,
      categoryKey: categoryKey(c.row.category),
      seenAt: new Date(c.row.fetched_at).toISOString(),
      timeLabel,
      excerptText,
    }
  })
}

export default async function Home() {
  const [index, { changes }, geo] = await Promise.all([
    getSiteIndex(),
    getChanges({ kind: 'posted' }, 80),
    getParkGeo(),
  ])
  const { parks, alerts, hazardGeo } = index
  const now = new Date().toISOString()
  const months = monthsBetween(RECORD_START_DAY.slice(0, 7), dayKey(now).slice(0, 7))
  const postedNow = parks.reduce((n, p) => n + p.activeAlerts, 0)

  const dispatch = groupRecentAlerts(changes)

  const topTopics: HomeTopicItem[] = [...hazardGeo.rows]
    .filter((r) => r.totalAlerts > 0)
    .sort((a, b) => b.totalAlerts - a.totalAlerts || a.label.localeCompare(b.label))
    .slice(0, 6)
    .map((r) => ({ label: r.label, search: r.search, alerts: r.totalAlerts, parks: r.totalParks }))

  const mapData =
    geo.size > 0
      ? historicalParkMapData(parks, alerts, geo, now, RECORD_START_DAY, months)
      : { months, parks: [] }

  const npCodeSet = new Set(parks.filter((p) => p.group === 'National Park').map((p) => p.code))

  const allParkCoords: { code: string; x: number; y: number }[] = []
  const npParkCoords: { code: string; x: number; y: number }[] = []
  const seenCoords = new Set<string>()
  for (const [code, loc] of geo) {
    if (NON_GEOGRAPHIC_PARK_CODES.has(code) || seenCoords.has(code)) continue
    const xy = projectPark(loc)
    if (xy) {
      const pt = { code, x: xy[0], y: xy[1] }
      allParkCoords.push(pt)
      if (npCodeSet.has(code)) npParkCoords.push(pt)
      seenCoords.add(code)
    }
  }

  // Build compact timeline data for all flagship National Parks (zero extra DB queries).
  const alertsByNp = new Map<string, HomeTimelineAlert[]>()
  for (const a of alerts) {
    if (!npCodeSet.has(a.parkCode)) continue
    const list = alertsByNp.get(a.parkCode) ?? []
    const end = a.isActive ? now : a.removedAt ?? a.latestSeenAt
    const endKnown = a.isActive || Boolean(a.removedAt)
    list.push({
      id: compactAlertId(a.npsAlertId),
      title: a.title,
      category: categoryKey(a.category),
      start: a.firstSeenAt,
      end,
      ongoing: a.isActive,
      endKnown,
      startCensored: postedBeforeRecord(a.firstSeenAt, a.firstNpsDate),
    })
    alertsByNp.set(a.parkCode, list)
  }

  const timelineParks: HomeTimelinePark[] = parks
    .filter((p) => p.group === 'National Park' && (alertsByNp.get(p.code)?.length ?? 0) > 0)
    .sort((a, b) => b.recordedAlerts - a.recordedAlerts || b.activeAlerts - a.activeAlerts || a.name.localeCompare(b.name))
    .map((p) => {
      const list = alertsByNp.get(p.code) ?? []
      // Cap per-park payload at 40 most recent/ongoing alerts so SSR HTML stays lightweight.
      list.sort((a, b) => Number(b.ongoing) - Number(a.ongoing) || b.end.localeCompare(a.end))
      const loc = geo.get(p.code)
      return {
        code: p.code,
        name: p.name,
        ...(loc?.states ? { states: loc.states } : {}),
        activeCount: p.activeAlerts,
        totalCount: p.recordedAlerts,
        alerts: list.slice(0, 40),
      }
    })

  return (
    <>
      <TitleBand
        title="National Park alerts"
        aside={
          <span className="font-mono text-xs text-ink-muted tabular">
            {fmt(postedNow)} active · {fmt(alerts.length)} archived since Jan 2, 2026
          </span>
        }
      />

      <main id="main" className="mx-auto max-w-5xl px-5 py-5 sm:px-8">
        <HomeDashboard
          mapParks={mapData.parks}
          allParkCoords={allParkCoords}
          npParkCoords={npParkCoords}
          months={mapData.months}
          dispatch={dispatch}
          parksForDatalist={parks.map((p) => ({ code: p.code, name: p.name }))}
          timelineParks={timelineParks}
          topTopics={topTopics}
          now={now}
        />
      </main>
    </>
  )
}
