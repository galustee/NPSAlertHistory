import type { Metadata } from 'next'
import Link from 'next/link'
import TitleBand from '@/app/components/TitleBand'
import ActiveStockChart from '@/app/components/ActiveStockChart'
import SeasonalMapAtlas from '@/app/components/SeasonalMapAtlas'
import ActiveAgeBeeswarm from '@/app/components/ActiveAgeBeeswarm'
import ParkBehaviorChart from '@/app/components/ParkBehaviorChart'
import { TrendsFilterProvider } from '@/app/components/TrendsFilterContext'
import type { ShockwaveEvent } from '@/lib/analytics'
import { computeWilsonFunnel } from '@/lib/data-science'
import { activeAgeFinding, busiestDayFinding, longDate, parkShareFinding, seasonFinding } from '@/lib/findings'
import { getTrendsData } from '@/lib/insights-data'
import { RECORD_START_DAY } from '@/lib/timeline'

// Rendered per request; data comes from the five-minute cache in lib/queries.ts.
export const dynamic = 'force-dynamic'

const title = 'Trends'
const description =
  'National Park Service alerts recorded since January 2026: the busiest days, how long alerts stay up, weather by season, and how parks compare.'

export const metadata: Metadata = {
  title: 'National Park alert trends',
  description,
  alternates: { canonical: '/trends' },
  openGraph: { title: 'National Park alert trends', description, url: '/trends', type: 'website' },
}

function nowIso() {
  return new Date().toISOString()
}

const fmt = (n: number) => n.toLocaleString('en-US')

function monthShort(m: string) {
  return new Date(m + '-15T12:00:00Z').toLocaleDateString('en-US', { month: 'short', timeZone: 'UTC' })
}

export default async function TrendsPage() {
  const now = nowIso()
  const { hazardAtlas, allParkCoords, posted, postedExplorer, ageSummary, pulse, behavior, totalAlerts } =
    await getTrendsData(now)

  const since = longDate(RECORD_START_DAY)
  const thisMonth = now.slice(0, 7)
  const partialMonthNote =
    thisMonth === hazardAtlas.months[hazardAtlas.months.length - 1]
      ? `${monthShort(thisMonth)} runs through day ${Number(now.slice(8, 10))}`
      : undefined
  const funnel = computeWilsonFunnel(behavior.points)

  return (
    <>
      <TitleBand title={title}>
        <p>
          What {fmt(totalAlerts)} National Park Service alerts show, recorded since {since}.
        </p>
      </TitleBand>

      <TrendsFilterProvider>
        <main id="main" className="mx-auto max-w-6xl px-5 pb-6 sm:px-8">
          <Section
            id="posted"
            finding={busiestDayFinding(pulse.days) ?? 'New alerts by week'}
            detail={`New alerts by week and category since ${since}. ${fmt(posted.totalPosted)} alerts from ${fmt(posted.parksHit)} parks. Alerts already up when recording began are left out.`}
          >
            <ActiveStockChart
              posted={posted}
              shockwaves={pulse.shockwaves}
              postedExplorer={postedExplorer}
              allParkCoords={allParkCoords}
            />
            {pulse.shockwaves.length > 1 && <BusiestDays days={pulse.shockwaves} />}
          </Section>

          <Section
            id="age"
            finding={activeAgeFinding(ageSummary.points) ?? 'How long current alerts have been up'}
            detail="Alerts posted on nps.gov now, by how long they have been up. Pick a band to list its alerts, longest first."
          >
            <ActiveAgeBeeswarm summary={ageSummary} now={now} />
          </Section>

          <Section
            id="season"
            finding={seasonFinding(hazardAtlas.months, hazardAtlas.rows) ?? 'Weather alerts by season'}
            detail="Parks with alerts that mention each topic. A bigger dot is more alerts, scaled within each row."
          >
            <SeasonalMapAtlas atlas={hazardAtlas} allParkCoords={allParkCoords} partialMonthNote={partialMonthNote} />
          </Section>

          <Section
            id="parks"
            finding={
              parkShareFinding(behavior.points, funnel.meanShare, funnel.statusByCode) ??
              'Share of alerts that are closures or danger warnings, by park'
            }
            detail={`Each dot is one of ${fmt(behavior.points.length)} parks with at least three alerts. Dots outside the shaded band differ from the average by more than chance would explain.`}
          >
            <ParkBehaviorChart behavior={behavior} />
          </Section>
        </main>
      </TrendsFilterProvider>
    </>
  )
}

function BusiestDays({ days }: { days: ShockwaveEvent[] }) {
  return (
    <table className="mt-8 w-full max-w-3xl text-sm">
      <caption className="mb-1 text-left font-semibold">Days with the most parks posting</caption>
      <thead>
        <tr className="border-b border-rule text-left text-xs text-ink-muted">
          <th scope="col" className="py-2 pr-4 font-medium">Day</th>
          <th scope="col" className="py-2 pr-4 text-right font-medium">Parks</th>
          <th scope="col" className="py-2 pr-6 text-right font-medium">Alerts</th>
          <th scope="col" className="hidden py-2 font-medium sm:table-cell">Common words in the titles</th>
        </tr>
      </thead>
      <tbody>
        {days.map((d) => (
          <tr key={d.day} className="border-b border-rule">
            <td className="py-2 pr-4">
              <Link href={`/changes?from=${d.day}&to=${d.day}`}>{longDate(d.day)}</Link>
            </td>
            <td className="tabular py-2 pr-4 text-right">{fmt(d.parkCount)}</td>
            <td className="tabular py-2 pr-6 text-right">{fmt(d.total)}</td>
            <td className="hidden py-2 text-ink-muted sm:table-cell">{d.topTerms.join(', ')}</td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}

/** A chart titled by what it shows, with a plain line on what is counted. */
function Section({
  id,
  finding,
  detail,
  children,
}: {
  id: string
  finding: string
  detail: string
  children: React.ReactNode
}) {
  return (
    <section id={id} aria-labelledby={`${id}-heading`} className="mt-10 scroll-mt-6 first:mt-8 sm:mt-20 sm:first:mt-10">
      <h2 id={`${id}-heading`} className="max-w-3xl text-xl font-semibold leading-snug sm:text-2xl">
        {finding}
      </h2>
      <p className="mb-5 mt-1.5 max-w-3xl text-sm text-ink-muted">{detail}</p>
      {children}
    </section>
  )
}
