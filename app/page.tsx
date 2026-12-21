import type { Metadata } from 'next'
import Link from 'next/link'
import TitleBand from '@/app/components/TitleBand'
import HomeDashboard from '@/app/components/HomeDashboard'
import { computeParkBehavior, computeSystemPulse } from '@/lib/analytics'
import { computeActiveAgePoints, computeWilsonFunnel } from '@/lib/data-science'
import { activeAgeFinding, busiestDayFinding, longDate, parkShareFinding, seasonFinding } from '@/lib/findings'
import { currentSevereAlerts } from '@/lib/home-list'
import { getParkGeo } from '@/lib/park-locations'
import { historicalParkMapData, projectPark } from '@/lib/park-map'
import { NON_GEOGRAPHIC_PARK_CODES } from '@/lib/paths'
import { getSiteIndex } from '@/lib/queries'
import { dayKey } from '@/lib/time'
import { monthsBetween, RECORD_START_DAY } from '@/lib/timeline'

// Rendered per request; data comes from the five-minute cache in lib/queries.ts.
export const dynamic = 'force-dynamic'

export const metadata: Metadata = { alternates: { canonical: '/' } }

const fmt = (n: number) => n.toLocaleString('en-US')

export default async function Home() {
  const [index, geo] = await Promise.all([getSiteIndex(), getParkGeo()])
  const { parks, alerts, hazardGeo } = index
  const now = new Date().toISOString()
  const months = monthsBetween(RECORD_START_DAY.slice(0, 7), dayKey(now).slice(0, 7))
  const activeAlerts = parks.reduce((n, p) => n + p.activeAlerts, 0)
  const activeParks = parks.filter((p) => p.activeAlerts > 0).length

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

  const behavior = computeParkBehavior(alerts, parks, now, NON_GEOGRAPHIC_PARK_CODES)
  const funnel = computeWilsonFunnel(behavior.points)
  const findings = [
    { id: 'age', text: activeAgeFinding(computeActiveAgePoints(alerts, now).points) },
    { id: 'posted', text: busiestDayFinding(computeSystemPulse(alerts, now).days) },
    { id: 'season', text: seasonFinding(hazardGeo.months, hazardGeo.rows) },
    { id: 'parks', text: parkShareFinding(behavior.points, funnel.meanShare, funnel.statusByCode) },
  ].filter((f) => f.text !== null)

  return (
    <>
      <TitleBand title="National Park alerts">
        <p className="text-base">
          Parks have {fmt(activeAlerts)} alerts posted right now, at {fmt(activeParks)} of {fmt(parks.length)} National
          Park Service sites. Landlog has recorded {fmt(alerts.length)} since {longDate(RECORD_START_DAY)}, and keeps each
          one after the park takes it down.
        </p>
      </TitleBand>

      <main id="main" className="mx-auto max-w-6xl px-5 py-6 sm:px-8">
        <HomeDashboard
          mapParks={mapData.parks}
          allParkCoords={allParkCoords}
          npParkCoords={npParkCoords}
          months={mapData.months}
          severeNow={currentSevereAlerts(alerts, npCodeSet)}
          parksForDatalist={parks.map((p) => ({ code: p.code, name: p.name }))}
          today={dayKey(now)}
        />

        {findings.length > 0 && (
          <section aria-labelledby="home-trends-heading" className="mt-16">
            <h2 id="home-trends-heading" className="text-xl font-semibold leading-snug sm:text-2xl">
              Trends
            </h2>
            <ul className="mt-4 grid gap-x-12 gap-y-5 sm:grid-cols-2">
              {findings.map((f) => (
                <li key={f.id}>
                  <Link href={`/trends#${f.id}`}>{f.text}</Link>
                </li>
              ))}
            </ul>
          </section>
        )}
      </main>
    </>
  )
}
