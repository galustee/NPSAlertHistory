import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import TitleBand from '@/app/components/TitleBand'
import AlertCard from '@/app/components/AlertCard'
import Link from 'next/link'
import ParkTimeline from '@/app/components/ParkTimeline'
import PastAlertTable from '@/app/components/PastAlertTable'
import DateLookupForm from '@/app/components/DateLookupForm'
import { getPark } from '@/lib/queries'
import { getParkGeo } from '@/lib/park-locations'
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

function formatCoords(lat: number, lon: number): string {
  return `${Math.abs(lat).toFixed(2)}° ${lat >= 0 ? 'N' : 'S'}, ${Math.abs(lon).toFixed(2)}° ${lon >= 0 ? 'E' : 'W'}`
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
  const [data, geo] = await Promise.all([load(code), getParkGeo()])
  if (!data) notFound()
  const { park, current, past, stats } = data
  const loc = geo.get(park.park_code)

  const kickerParts = [
    park.designation,
    loc?.states ? loc.states.replaceAll(',', ', ') : null,
    loc ? formatCoords(loc.lat, loc.lon) : null,
    park.park_code.toUpperCase(),
  ].filter(Boolean)

  return (
    <>
      <TitleBand
        title={park.name}
        kicker={<span className="font-mono tracking-[0.06em]">{kickerParts.join(' · ')}</span>}
      >
        <p className="tabular">
          {current.length} posted now · {stats.recorded} recorded since {formatDayKey(RECORD_START_DAY)}
        </p>
        <p className="mt-2.5 flex flex-wrap gap-x-5 gap-y-1 text-sm">
          <Link href={`/changes?park=${park.park_code}`} className="text-band-ink/90 hover:text-band-ink">
            Changes
          </Link>
          <a href="#lookup-heading" className="text-band-ink/90 hover:text-band-ink">
            Posted on a date
          </a>
          <a href={`/feeds/changes.xml?park=${park.park_code}`} className="text-band-ink/90 hover:text-band-ink">
            RSS feed
          </a>
          <a
            href={`https://www.nps.gov/${park.park_code}/planyourvisit/conditions.htm`}
            rel="noopener noreferrer"
            className="text-band-ink/90 hover:text-band-ink"
          >
            Conditions on NPS.gov ↗
          </a>
        </p>
      </TitleBand>

      <main id="main" className="mx-auto max-w-5xl px-5 py-8 sm:px-8 *:max-w-4xl">
        <section aria-labelledby="current-heading">
          <h2 id="current-heading" className="border-b-2 border-rule-strong pb-2 text-2xl font-bold">
            Posted now
          </h2>
          {current.length === 0 ? (
            <p className="mt-4 border border-rule bg-surface px-5 py-6 text-ink-muted">No alerts posted right now.</p>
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
          <p className="border border-rule bg-surface px-4 py-3 text-sm text-ink-muted sm:hidden">
            The timeline needs a wider screen. Every alert is listed on this page.
          </p>
        </section>

        {past.length > 0 && (
          <section aria-labelledby="past-heading" className="mt-12">
            <h2 id="past-heading" className="mb-3 border-b-2 border-rule-strong pb-2 text-2xl font-bold">
              No longer posted
            </h2>
            <PastAlertTable records={past} parkCode={park.park_code} now={nowIso()} />
          </section>
        )}

        <section aria-labelledby="lookup-heading" className="mt-12 scroll-mt-6">
          <h2 id="lookup-heading" className="mb-1 border-b-2 border-rule-strong pb-2 text-2xl font-bold">
            Posted on a date
          </h2>
          <p className="mb-4 mt-2 text-sm text-ink-muted">What this park had posted on a day or across a range of days.</p>
          <div className="border border-rule bg-surface p-4 sm:p-5">
            <DateLookupForm parkCode={park.park_code} />
          </div>
        </section>
      </main>
    </>
  )
}

function nowIso(): string {
  return new Date().toISOString()
}
