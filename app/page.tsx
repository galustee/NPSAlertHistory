import type { Metadata } from 'next'
import Link from 'next/link'
import DateLookup from '@/app/components/DateLookup'
import HomeDashboard, { type DispatchItem } from '@/app/components/HomeDashboard'
import HomeTimeline, { type HomeTimelinePark } from '@/app/components/HomeTimeline'
import ParkFinder from '@/app/components/ParkFinder'
import TitleBand from '@/app/components/TitleBand'
import { getChanges, getSiteIndex, type ChangeWithPark } from '@/lib/queries'
import { categoryKey } from '@/lib/categories'
import { getParkGeo } from '@/lib/park-locations'
import { historicalParkMapData, projectPark } from '@/lib/park-map'
import { alertPath, NON_GEOGRAPHIC_PARK_CODES } from '@/lib/paths'
import { dayKey } from '@/lib/time'
import { summaryToTimeline, type TimelineAlert } from '@/lib/timeline-rows'
import { monthsBetween, RECORD_START_DAY } from '@/lib/timeline'

// Rendered per request; data comes from the shared copy in lib/archive.ts.
export const dynamic = 'force-dynamic'

export const metadata: Metadata = { alternates: { canonical: '/' } }

const fmt = (n: number) => n.toLocaleString('en-US')

/** The newest alerts, with one entry for a notice several parks posted at once. */
function newestAlerts(changes: ChangeWithPark[]): DispatchItem[] {
  const seen = new Map<string, DispatchItem>()
  for (const { row, park, day } of changes) {
    const key = [day, row.category, row.title, row.description].join('|')
    const existing = seen.get(key)
    if (existing) {
      if (!existing.parks.some((p) => p.code === park.code)) existing.parks.push(park)
      continue
    }
    const text = (row.description ?? '').trim()
    seen.set(key, {
      id: row.id,
      href: alertPath(park.code, row.nps_alert_id, row.title),
      parks: [park],
      title: row.title,
      categoryKey: categoryKey(row.category),
      day,
      text: text ? text.slice(0, 240) : null,
    })
  }
  return [...seen.values()]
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

  const topics = [...hazardGeo.rows]
    .filter((r) => r.totalAlerts > 0)
    .sort((a, b) => b.totalAlerts - a.totalAlerts || a.label.localeCompare(b.label))
    .slice(0, 6)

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

  const alertsByNp = new Map<string, TimelineAlert[]>()
  for (const a of alerts) {
    if (!npCodeSet.has(a.parkCode)) continue
    const list = alertsByNp.get(a.parkCode) ?? []
    list.push(summaryToTimeline(a, now))
    alertsByNp.set(a.parkCode, list)
  }

  const timelineParks: HomeTimelinePark[] = parks
    .filter((p) => p.group === 'National Park' && (alertsByNp.get(p.code)?.length ?? 0) > 0)
    .sort((a, b) => b.recordedAlerts - a.recordedAlerts || b.activeAlerts - a.activeAlerts || a.name.localeCompare(b.name))
    .map((p) => {
      const list = alertsByNp.get(p.code) ?? []
      // Cap per-park payload at 40 most recent/ongoing alerts so SSR HTML stays lightweight.
      list.sort((a, b) => Number(b.ongoing) - Number(a.ongoing) || b.end.localeCompare(a.end))
      return {
        code: p.code,
        name: p.name,
        activeCount: p.activeAlerts,
        totalCount: p.recordedAlerts,
        alerts: list.slice(0, 40),
      }
    })

  const parkOptions = parks.map((p) => ({ code: p.code, name: p.name }))
  const today = dayKey(now)

  return (
    <>
      <TitleBand
        title="National Park alerts"
        aside={
          <div className="w-full sm:w-96">
            <ParkFinder parks={parkOptions} />
          </div>
        }
      >
        <p>
          {fmt(postedNow)} posted now. {fmt(alerts.length)} kept since January 2, 2026.
        </p>
      </TitleBand>

      <main id="main" className="mx-auto max-w-7xl px-5 py-7 sm:px-8">
        <HomeDashboard
          mapParks={mapData.parks}
          allParkCoords={allParkCoords}
          npParkCoords={npParkCoords}
          months={mapData.months}
          dispatch={newestAlerts(changes)}
        />

        {timelineParks.length > 0 && <HomeTimeline parks={timelineParks} now={now} />}

        <div className="mt-16 grid gap-x-12 gap-y-12 lg:grid-cols-2 lg:items-start">
          <section aria-labelledby="lookup-heading">
            <h2 id="lookup-heading" className="mb-4 border-b border-rule-strong pb-2 text-lg font-semibold leading-tight">
              What was posted on a given day
            </h2>
            <DateLookup parks={parkOptions} today={today} defaultCode={timelineParks[0]?.code ?? parks[0]?.code ?? ''} />
          </section>

          {topics.length > 0 && (
            <section aria-labelledby="topics-heading">
              <div className="flex items-baseline justify-between gap-4 border-b border-rule-strong pb-2">
                <h2 id="topics-heading" className="text-lg font-semibold leading-tight">
                  What alerts mention
                </h2>
                <Link href="/trends" className="text-sm">
                  Trends
                </Link>
              </div>
              <ol className="divide-y divide-rule border-b border-rule text-sm">
                {topics.map((t) => (
                  <li key={t.label}>
                    <Link
                      href={`/search?q=${encodeURIComponent(t.search)}`}
                      className="group grid grid-cols-[9rem_1fr_3rem] items-center gap-3 py-2 no-underline"
                    >
                      <span className="truncate font-medium group-hover:underline">{t.label}</span>
                      <span aria-hidden="true" className="h-2.5">
                        <span className="block h-full bg-chart" style={{ width: `${(t.totalAlerts / topics[0].totalAlerts) * 100}%` }} />
                      </span>
                      <span className="text-right">{fmt(t.totalAlerts)}</span>
                    </Link>
                  </li>
                ))}
              </ol>
            </section>
          )}
        </div>
      </main>
    </>
  )
}
