import type { Metadata } from 'next'
import { redirect } from 'next/navigation'
import ParkDirectory, { type DirectoryPark } from '@/app/components/ParkDirectory'
import TitleBand from '@/app/components/TitleBand'
import { getParkGeo } from '@/lib/park-locations'
import { stateNames } from '@/lib/park-names'
import { parkPath } from '@/lib/paths'
import { getSiteIndex } from '@/lib/queries'
import { dayKey } from '@/lib/time'
import { RECORD_START_DAY } from '@/lib/timeline'
import { postedByDay, shiftDay, STACK } from '@/lib/year'

// Rendered per request; data comes from the five-minute cache in lib/queries.ts.
export const dynamic = 'force-dynamic'

const title = 'All National Park Service units'
const description =
  'Every park, monument, historic site, seashore and trail that publishes NPS alerts, with how many alerts each has posted now.'

export const metadata: Metadata = {
  title,
  description,
  alternates: { canonical: '/parks' },
  openGraph: { title, description, url: '/parks', type: 'website' },
}

export default async function ParksPage({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const [{ parks, alerts }, geo, { q }] = await Promise.all([getSiteIndex(), getParkGeo(), searchParams])
  // A name picked from the home page suggestions goes straight to the park.
  const query = typeof q === 'string' ? q.trim().toLowerCase() : ''
  const exact = query ? parks.filter((p) => p.name.toLowerCase() === query || p.code === query) : []
  if (exact.length === 1) redirect(parkPath(exact[0].code))

  const today = dayKey(new Date())
  const byDay = postedByDay(alerts)
  const dayList: string[] = []
  for (let d = RECORD_START_DAY; d <= today; d = shiftDay(d, 1)) dayList.push(d)
  const ticks = new Map<string, string[]>()
  dayList.forEach((d, i) => {
    for (const a of byDay.get(d) ?? []) {
      const paths = ticks.get(a.parkCode) ?? STACK.map(() => '')
      const tick = `M${i}.5 0v10`
      const k = STACK.indexOf(a.cause)
      if (!paths[k].endsWith(tick)) paths[k] += tick
      ticks.set(a.parkCode, paths)
    }
  })

  const codes = new Set<string>()
  const rows: DirectoryPark[] = parks.map((p) => {
    const stateCodes = (geo.get(p.code)?.states ?? '').split(',').map((s) => s.trim()).filter(Boolean)
    stateCodes.forEach((s) => codes.add(s))
    return {
      code: p.code,
      name: p.name,
      states: stateNames(stateCodes.join(',')),
      stateCodes,
      now: p.activeAlerts,
      total: p.recordedAlerts,
      ticks: ticks.get(p.code) ?? [],
    }
  })
  const states = [...codes].map((c): [string, string] => [c, stateNames(c) ?? c]).sort((a, b) => a[1].localeCompare(b[1]))
  const months = dayList.flatMap((d, i) =>
    (i === 0 || d.endsWith('-01')) && i < dayList.length - 12
      ? [{ i, label: new Date(d + 'T12:00:00Z').toLocaleDateString('en-US', { month: 'short', timeZone: 'UTC' }) }]
      : []
  )
  const withAlerts = parks.filter((p) => p.activeAlerts > 0).length

  return (
    <>
      <TitleBand title="Parks" lines={[`${withAlerts} of ${parks.length} have`, 'an alert up now']} />
      <main id="main" className="mx-auto max-w-[100rem] px-5 pb-10 pt-6 sm:px-8">
        <ParkDirectory
          parks={rows}
          states={states}
          months={months}
          days={dayList.length}
          initialQuery={typeof q === 'string' ? q.slice(0, 80) : ''}
        />
      </main>
    </>
  )
}
