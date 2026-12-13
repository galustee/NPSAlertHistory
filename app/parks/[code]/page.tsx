import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import TitleBand from '@/app/components/TitleBand'
import AlertCard from '@/app/components/AlertCard'
import Link from 'next/link'
import ParkTimeline from '@/app/components/ParkTimeline'
import PastAlertTable from '@/app/components/PastAlertTable'
import DateLookupForm from '@/app/components/DateLookupForm'
import { getPark } from '@/lib/queries'
import { parkCodeSchema } from '@/lib/validation'
import { RECORD_START_DAY } from '@/lib/timeline'
import { formatDayKey } from '@/lib/time'

// Rendered per request; data comes from the five-minute cache in lib/queries.ts.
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
  const description = `Every National Park Service alert posted for ${name}: closures, cautions and conditions, with the full history of how each alert changed.`
  return {
    title,
    description,
    alternates: {
      canonical: `/parks/${code}`,
      types: { 'application/rss+xml': `/feeds/changes.xml?park=${code}` },
    },
    openGraph: { title, description, url: `/parks/${code}`, type: 'website' },
  }
}

export default async function ParkPage({ params }: Params) {
  const { code } = await params
  const data = await load(code)
  if (!data) notFound()
  const { park, current, past, stats } = data

  return (
    <>
      <TitleBand title={park.name} kicker={park.designation}>
        <p className="tabular">
          {current.length} posted now · {stats.recorded} recorded since {formatDayKey(RECORD_START_DAY)}
        </p>
        <p className="mt-2 flex flex-wrap gap-x-4 text-sm">
          <Link href={`/changes?park=${park.park_code}`} className="text-band-ink underline">
            Changes
          </Link>
          <a href="#lookup-heading" className="text-band-ink underline">
            Posted on a date
          </a>
          <a href={`/feeds/changes.xml?park=${park.park_code}`} className="text-band-ink underline">
            RSS
          </a>
          <a href={`https://www.nps.gov/${park.park_code}/planyourvisit/conditions.htm`} rel="noopener noreferrer" className="text-band-ink underline">
            Conditions on NPS.gov
          </a>
        </p>
      </TitleBand>

      <main id="main" className="mx-auto max-w-5xl px-5 py-8 sm:px-8 *:max-w-4xl">
        <section aria-labelledby="current-heading">
          <h2 id="current-heading" className="border-b-2 border-rule-strong pb-2 text-2xl font-bold">
            Posted now
          </h2>
          {current.length === 0 ? (
            <p className="py-6 text-ink-muted">None.</p>
          ) : (
            <div>
              {current.map((alert) => (
                <AlertCard key={alert.npsAlertId} alert={alert} parkCode={park.park_code} />
              ))}
            </div>
          )}
        </section>

        <section aria-labelledby="year-heading" className="mt-12">
          <h2 id="year-heading" className="mb-3 border-b-2 border-rule-strong pb-2 text-2xl font-bold">
            Past 12 months
          </h2>
          <div className="hidden sm:block">
            <ParkTimeline records={[...current, ...past]} parkCode={park.park_code} now={nowIso()} />
          </div>
          <p className="text-sm text-ink-muted sm:hidden">The timeline needs a wider screen. Every alert is listed on this page.</p>
        </section>

        {past.length > 0 && (
          <section aria-labelledby="past-heading" className="mt-12">
            <h2 id="past-heading" className="mb-3 text-2xl font-bold">
              No longer posted
            </h2>
            <PastAlertTable records={past} parkCode={park.park_code} now={nowIso()} />
          </section>
        )}

        <section aria-labelledby="lookup-heading" className="mt-12">
          <h2 id="lookup-heading" className="mb-1 text-lg font-bold">
            Posted on a date
          </h2>
          <p className="mb-3 text-sm text-ink-muted">What this park had posted on a day or across a range of days.</p>
          <DateLookupForm parkCode={park.park_code} />
        </section>
      </main>
    </>
  )
}

function nowIso(): string {
  return new Date().toISOString()
}
