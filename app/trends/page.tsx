import type { Metadata } from 'next'
import TitleBand from '@/app/components/TitleBand'
import ActiveStockChart from '@/app/components/ActiveStockChart'
import LatSeasonalityChart from '@/app/components/LatSeasonalityChart'
import HazardAtlas from '@/app/components/HazardAtlas'
import SystemPulseCalendar from '@/app/components/SystemPulseCalendar'
import SurvivalCurveChart from '@/app/components/SurvivalCurveChart'
import ActiveAgeBeeswarm from '@/app/components/ActiveAgeBeeswarm'
import CategoryTransitionMatrix from '@/app/components/CategoryTransitionMatrix'
import VolatileAlertsGallery from '@/app/components/VolatileAlertsGallery'
import ParkBehaviorChart from '@/app/components/ParkBehaviorChart'
import { getTrendsData } from '@/lib/insights-data'
import { RECORD_START_DAY } from '@/lib/timeline'

// Rendered per request; data comes from the five-minute cache in lib/queries.ts.
export const dynamic = 'force-dynamic'

const title = 'Trends'
const description =
  'Historical patterns across National Park Service alerts: active alert stock, polling coverage, latitude seasonality, survival half-life, staleness, severity transitions, and park funnel profiles.'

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
    latSeasonality,
    stock,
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
        <p>Historical record of active alert load, hazard geography, lifespan, wording edits, and sampling coverage.</p>
      </TitleBand>

      <main id="main" className="mx-auto max-w-5xl px-5 py-6 sm:px-8">
        <Section id="stock" heading="Year at a glance" meta={`peak ${fmt(stock.maxStock)} live`} flush>
          <ActiveStockChart stock={stock} coverage={coverage} shockwaves={pulse.shockwaves} />
        </Section>

        <Section
          id="latitude"
          heading="Seasonal march by latitude"
          meta={`${fmt(latSeasonality.parksMapped)} mapped parks`}
        >
          <LatSeasonalityChart data={latSeasonality} />
        </Section>

        <Section id="hazards" heading="Hazards across the U.S.">
          <HazardAtlas atlas={hazardAtlas} partialMonthNote={partialMonthNote} />
        </Section>

        <Section id="pulse" heading="Daily system pulse" meta={`${fmt(pulse.totalPosted)} posted`}>
          <SystemPulseCalendar pulse={pulse} coverage={coverage} />
        </Section>

        <Section
          id="survival"
          heading="How long alerts stay live"
          meta={`${fmt(survival.totalObserved)} tracked`}
        >
          <SurvivalCurveChart summary={survival} />
        </Section>

        <Section id="staleness" heading="Active alert age" meta={`${fmt(ageSummary.points.length)} active`}>
          <ActiveAgeBeeswarm summary={ageSummary} />
        </Section>

        <Section
          id="transitions"
          heading="Severity changes"
          meta={`${fmt(transitions.totalTransitions)} changes`}
        >
          <CategoryTransitionMatrix transitions={transitions} />
        </Section>

        <Section
          id="volatile"
          heading="Most-edited alerts"
          meta={`${fmt(volatileAlerts.length)} shown`}
        >
          <VolatileAlertsGallery
            items={volatileAlerts}
            startIso={`${RECORD_START_DAY}T00:00:00Z`}
            endIso={now}
          />
        </Section>

        <Section id="parks" heading="Park profiles" meta={`${fmt(behavior.points.length)} parks`}>
          <ParkBehaviorChart behavior={behavior} />
        </Section>
      </main>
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
    <section id={id} aria-labelledby={`${id}-heading`} className={`scroll-mt-6 ${flush ? '' : 'mt-12'}`}>
      <div className="mb-3 flex items-baseline justify-between gap-4 border-b border-rule-strong pb-2">
        <h2 id={`${id}-heading`} className="text-lg font-semibold">
          {heading}
        </h2>
        {meta && <span className="shrink-0 font-mono text-xs text-ink-muted tabular">{meta}</span>}
      </div>
      {children}
    </section>
  )
}
