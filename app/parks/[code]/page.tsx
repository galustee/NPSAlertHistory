import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import TitleBand from '@/app/components/TitleBand'
import AlertCard from '@/app/components/AlertCard'
import Link from 'next/link'
import AlertTimeline from '@/app/components/AlertTimeline'
import DateLookupForm from '@/app/components/DateLookupForm'
import ParkMonths from '@/app/components/ParkMonths'
import { computeParkDossier } from '@/lib/analytics'
import { stateNames } from '@/lib/park-names'
import { getPark } from '@/lib/queries'
import { getParkGeo } from '@/lib/park-locations'
import { formatShortDay } from '@/lib/time'
import { firstNpsDay, postedDay } from '@/lib/timeline'
import { recordToTimeline } from '@/lib/timeline-rows'
import { parkCodeSchema } from '@/lib/validation'

// Rendered per request; data comes from the shared copy in lib/archive.ts.
export const dynamic = 'force-dynamic'

type Params = { params: Promise<{ code: string }> }

async function load(code: string) {
  if (!parkCodeSchema.safeParse(code).success) return null
  return getPark(code)
}

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const { code } = await params
  const data = await load(code)
  if (!data) return { title: 'Park not found', robots: { index: false } }
  const name = data.park.name
  const title = `${name} alert history`
  const description = `National Park Service alert history for ${name}.`
  return {
    title,
    description,
    alternates: { canonical: `/parks/${code}` },
    openGraph: { title, description, url: `/parks/${code}`, type: 'website' },
  }
}

export default async function ParkPage({ params }: Params) {
  const { code } = await params
  const [data, geo] = await Promise.all([load(code), getParkGeo()])
  if (!data) notFound()
  const { park, past } = data
  const now = nowIso()
  const current = data.current
    .map((alert) => ({ alert, day: postedDay(alert.firstSeenAt, firstNpsDay(alert)) }))
    .sort((a, b) => b.day.localeCompare(a.day))
  const records = [...data.current, ...past]
  const { months, topHazards } = computeParkDossier(records, now)

  return (
    <>
      <TitleBand title={park.name} kicker={stateNames(geo.get(park.park_code)?.states)}>
        <p>
          {current.length} posted now. {records.length} kept since January 2, 2026.{' '}
          <a href={`https://www.nps.gov/${park.park_code}/planyourvisit/conditions.htm`} rel="noopener noreferrer" className="text-ink-muted hover:text-ink">
            Conditions on nps.gov
          </a>
        </p>
      </TitleBand>

      <main id="main" className="mx-auto max-w-7xl px-5 py-8 sm:px-8">
        <div className="grid gap-x-14 gap-y-12 lg:grid-cols-[1.75fr_1fr] lg:items-start">
          <section aria-labelledby="current-heading">
            <SectionHeading id="current-heading">Posted now</SectionHeading>
            {current.length === 0 ? (
              <p className="py-6 text-ink-muted">Nothing posted right now.</p>
            ) : (
              current.map(({ alert: a, day }) => (
                <AlertCard
                  key={a.npsAlertId}
                  wording={a.current}
                  npsAlertId={a.npsAlertId}
                  parkCode={park.park_code}
                  when={`Since ${formatShortDay(day + 'T17:00:00Z')}`}
                />
              ))
            )}
          </section>

          <div className="space-y-12">
            {months.some((m) => m.total > 0) && (
              <section aria-labelledby="months-heading">
                <SectionHeading id="months-heading">New alerts by month</SectionHeading>
                <div className="mt-2">
                  <ParkMonths months={months} parkCode={park.park_code} />
                </div>
              </section>
            )}
            {topHazards.length > 0 && (
              <section aria-labelledby="topics-heading">
                <SectionHeading id="topics-heading">What they mention</SectionHeading>
                <ul className="mt-3 flex flex-wrap gap-x-5 gap-y-1.5">
                  {topHazards.map((h) => (
                    <li key={h.label}>
                      <Link href={`/changes?park=${park.park_code}&q=${encodeURIComponent(h.search)}`} className="no-underline hover:underline">
                        {h.label} <span className="text-ink-muted">{h.count}</span>
                      </Link>
                    </li>
                  ))}
                </ul>
              </section>
            )}
            <section aria-labelledby="lookup-heading">
              <SectionHeading id="lookup-heading">What was posted on a given day</SectionHeading>
              <div className="mt-4">
                <DateLookupForm parkCode={park.park_code} />
              </div>
            </section>
          </div>
        </div>

        {records.length > 0 && (
          <section id="timeline" aria-labelledby="timeline-heading" className="mt-16 scroll-mt-6">
            <h2 id="timeline-heading" className="mb-4 text-lg font-semibold leading-tight">
              Every alert since January 2, 2026
            </h2>
            <AlertTimeline alerts={records.map((a) => recordToTimeline(a, now))} parkCode={park.park_code} now={now} limit={30} expandable />
          </section>
        )}
      </main>
    </>
  )
}

function SectionHeading({ id, children }: { id: string; children: React.ReactNode }) {
  return (
    <h2 id={id} className="border-b border-rule-strong pb-2 text-lg font-semibold leading-tight">
      {children}
    </h2>
  )
}

function nowIso(): string {
  return new Date().toISOString()
}
