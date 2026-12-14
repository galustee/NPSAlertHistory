import type { Metadata } from 'next'
import Link from 'next/link'
import TitleBand from '@/app/components/TitleBand'
import HazardAtlas from '@/app/components/HazardAtlas'
import SystemPulseCalendar from '@/app/components/SystemPulseCalendar'
import ParkBehaviorChart from '@/app/components/ParkBehaviorChart'
import CategoryTransitionMatrix from '@/app/components/CategoryTransitionMatrix'
import AlertAgeChart from '@/app/components/AlertAgeChart'
import { getTrendsData } from '@/lib/insights-data'
import { alertPath } from '@/lib/paths'

// Rendered per request; data comes from the five-minute cache in lib/queries.ts.
export const dynamic = 'force-dynamic'

const title = 'Trends'
const description =
  'One-year historical patterns across National Park Service alerts: hazard geography, multi-park spikes, park edit behavior, severity escalations, and alert longevity.'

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
  const { hazardAtlas, pulse, behavior, transitions, edited, stale, ageBuckets, totalAlerts } =
    await getTrendsData(now)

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
        <p>Seasonal hazard geography, multi-park spikes, park behavior, and severity changes across the archive.</p>
      </TitleBand>

      <main id="main" className="mx-auto max-w-5xl px-5 py-6 sm:px-8">
        <Section id="hazards" heading="Hazards across the U.S." flush>
          <HazardAtlas atlas={hazardAtlas} partialMonthNote={partialMonthNote} />
        </Section>

        <Section id="pulse" heading="Daily system pulse" meta={`${fmt(pulse.totalPosted)} posted`}>
          <SystemPulseCalendar pulse={pulse} />
        </Section>

        <Section id="parks" heading="How parks use alerts" meta={`${fmt(behavior.points.length)} parks`}>
          <ParkBehaviorChart behavior={behavior} />
        </Section>

        <Section
          id="transitions"
          heading="Severity changes"
          meta={`${fmt(transitions.totalTransitions)} changes`}
        >
          <CategoryTransitionMatrix transitions={transitions} />
        </Section>

        <Section id="staleness" heading="Active alert age" meta={`${fmt(stale.postedNow)} active`}>
          <AlertAgeChart buckets={ageBuckets} totalActive={stale.postedNow} />
        </Section>

        {edited.length > 0 && (
          <Section id="edited" heading="Most revised subjects">
            <ol className="grid gap-2.5 sm:grid-cols-2">
              {edited.map((g) => (
                <li
                  key={g.parkCode + g.stem}
                  className="border border-rule bg-surface px-4 py-3 text-sm transition-colors hover:bg-paper-raised/45"
                >
                  <Link
                    href={alertPath(g.parkCode, g.top.npsAlertId)}
                    className="block truncate font-medium no-underline hover:underline"
                  >
                    {g.stem}
                  </Link>
                  <p className="mt-0.5 font-mono text-xs text-ink-muted tabular">
                    {g.parkName} · {fmt(g.versions)}v{g.alerts > 1 ? ` · ${g.alerts} alerts` : ''}
                  </p>
                </li>
              ))}
            </ol>
          </Section>
        )}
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
