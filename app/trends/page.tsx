import type { Metadata } from 'next'
import TitleBand from '@/app/components/TitleBand'
import ActiveStockChart from '@/app/components/ActiveStockChart'
import HazardAtlas from '@/app/components/HazardAtlas'
import SeasonalMapAtlas from '@/app/components/SeasonalMapAtlas'
import SystemPulseCalendar from '@/app/components/SystemPulseCalendar'
import ActiveAgeBeeswarm from '@/app/components/ActiveAgeBeeswarm'
import SurvivalCurveChart from '@/app/components/SurvivalCurveChart'
import CategoryTransitionMatrix from '@/app/components/CategoryTransitionMatrix'
import VolatileAlertsGallery from '@/app/components/VolatileAlertsGallery'
import ParkBehaviorChart from '@/app/components/ParkBehaviorChart'
import { TrendsFilterProvider } from '@/app/components/TrendsFilterContext'
import { getTrendsData } from '@/lib/insights-data'
import { RECORD_START_DAY } from '@/lib/timeline'

// Rendered per request; data comes from the five-minute cache in lib/queries.ts.
export const dynamic = 'force-dynamic'

const title = 'Trends'
const description =
  'National Park Service alerts recorded since January 2026: volume, topics by park and season, active alert age, category changes, edits, and park comparisons.'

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
  const {
    hazardAtlas,
    allParkCoords,
    posted,
    postedExplorer,
    survival,
    ageSummary,
    coverage,
    pulse,
    behavior,
    transitions,
    volatileAlerts,
    totalAlerts,
  } = await getTrendsData(now)

  const thisMonth = now.slice(0, 7)
  const dayOfMonth = Number(now.slice(8, 10))
  const partialMonthNote =
    thisMonth === hazardAtlas.months[hazardAtlas.months.length - 1]
      ? `${monthShort(thisMonth)} through day ${dayOfMonth}`
      : undefined

  return (
    <>
      <TitleBand
        title={title}
        aside={
          <span className="font-mono text-xs text-ink-muted tabular">
            {fmt(totalAlerts)} archived alerts
          </span>
        }
      >
        <p>National Park Service alerts recorded since Jan 2, 2026.</p>
      </TitleBand>

      <TrendsFilterProvider>
        <main id="main" className="mx-auto max-w-5xl px-5 py-6 sm:px-8">
          <Section id="posted" heading="Alerts posted" meta={`${fmt(posted.totalPosted)} in 2026`} flush>
            <ActiveStockChart
              posted={posted}
              coverage={coverage}
              shockwaves={pulse.shockwaves}
              postedExplorer={postedExplorer}
              allParkCoords={allParkCoords}
            />
          </Section>

          <Section id="topics" heading="Alert topics">
            <HazardAtlas atlas={hazardAtlas} allParkCoords={allParkCoords} partialMonthNote={partialMonthNote} />
          </Section>

          <Section id="season" heading="By season" meta={`${fmt(allParkCoords.length)} parks`}>
            <SeasonalMapAtlas
              atlas={hazardAtlas}
              allParkCoords={allParkCoords}
              partialMonthNote={partialMonthNote}
            />
          </Section>

        <Section id="daily" heading="Daily count" meta={`${fmt(pulse.totalPosted)} posted`}>
          <SystemPulseCalendar pulse={pulse} coverage={coverage} />
        </Section>

        <Section id="age" heading="Age of active alerts" meta={`${fmt(ageSummary.points.length)} active`}>
          <ActiveAgeBeeswarm summary={ageSummary} exactRemovedCount={survival.exactRemovedCount} />
          {survival.exactRemovedCount >= 30 && <SurvivalCurveChart summary={survival} />}
        </Section>

        <Section
          id="transitions"
          heading="Category changes"
          meta={`${fmt(transitions.totalTransitions)} ${transitions.totalTransitions === 1 ? 'change' : 'changes'}`}
        >
          <CategoryTransitionMatrix transitions={transitions} />
        </Section>

        <Section
          id="edited"
          heading="Most-edited alerts"
          meta={`${fmt(volatileAlerts.length)} alerts`}
        >
          <VolatileAlertsGallery
            items={volatileAlerts}
            startIso={`${RECORD_START_DAY}T00:00:00Z`}
            endIso={now}
          />
        </Section>

        <Section id="parks" heading="By park" meta={`${fmt(behavior.points.length)} parks`}>
          <ParkBehaviorChart behavior={behavior} />
        </Section>
        </main>
      </TrendsFilterProvider>
    </>
  )
}

function Section({
  id,
  heading,
  meta,
  flush,
  children,
}: {
  id: string
  heading: string
  meta?: string
  flush?: boolean
  children: React.ReactNode
}) {
  return (
    <section id={id} aria-labelledby={`${id}-heading`} className={`scroll-mt-6 ${flush ? '' : 'mt-14'}`}>
      <div className="mb-4 flex items-baseline justify-between gap-4 border-b border-rule-strong pb-2">
        <h2 id={`${id}-heading`} className="text-lg font-semibold">
          {heading}
        </h2>
        {meta && <span className="shrink-0 font-mono text-xs text-ink-muted tabular">{meta}</span>}
      </div>
      {children}
    </section>
  )
}
