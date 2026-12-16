import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import TitleBand from '@/app/components/TitleBand'
import AlertCard from '@/app/components/AlertCard'
import Link from 'next/link'
import ParkTimeline from '@/app/components/ParkTimeline'
import ParkSeasonality from '@/app/components/ParkSeasonality'
import PastAlertTable from '@/app/components/PastAlertTable'
import DateLookupForm from '@/app/components/DateLookupForm'
import { computeParkDossier } from '@/lib/analytics'
import { getPark } from '@/lib/queries'
import { getParkGeo } from '@/lib/park-locations'
import { parkCodeSchema } from '@/lib/validation'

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
  const { park, current, past, stats } = data
  const loc = geo.get(park.park_code)
  const now = nowIso()
  const allRecords = [...current, ...past]
  const dossier = computeParkDossier(allRecords, now)

  const kickerParts = [
    park.designation,
    loc?.states ? loc.states.replaceAll(',', ', ') : null,
    loc ? formatCoords(loc.lat, loc.lon) : null,
    park.park_code.toUpperCase(),
  ].filter(Boolean)

  return (
    <>
      <TitleBand title={park.name} kicker={kickerParts.join(' · ')}>
        <div className="flex flex-wrap items-baseline gap-x-5 gap-y-1.5">
          <span className="font-mono text-xs tabular">
            {current.length} active · {stats.recorded} recorded
          </span>
          <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs">
            <Link href={`/changes?park=${park.park_code}`} className="text-ink-muted hover:text-ink">
              Changes
            </Link>
            <a href="#lookup-heading" className="text-ink-muted hover:text-ink">
              Date lookup
            </a>
            <a
              href={`https://www.nps.gov/${park.park_code}/planyourvisit/conditions.htm`}
              rel="noopener noreferrer"
              className="text-ink-muted hover:text-ink"
            >
              NPS.gov ↗
            </a>
          </div>
        </div>
      </TitleBand>

      <main id="main" className="mx-auto max-w-5xl px-5 py-6 sm:px-8 *:max-w-4xl">
        <section aria-labelledby="current-heading">
          <h2 id="current-heading" className="border-b border-rule-strong pb-2 text-lg font-semibold">
            Posted now
          </h2>
          {current.length === 0 ? (
            <p className="mt-4 border border-rule bg-surface px-5 py-6 text-sm text-ink-muted">No alerts posted right now.</p>
          ) : (
            <div>
              {current.map((alert) => (
                <AlertCard key={alert.npsAlertId} alert={alert} parkCode={park.park_code} />
              ))}
            </div>
          )}
        </section>

        {allRecords.length > 0 && (
          <section aria-labelledby="profile-heading" className="mt-10">
            <h2 id="profile-heading" className="mb-3 border-b border-rule-strong pb-2 text-lg font-semibold">
              1-year profile
            </h2>
            <ParkSeasonality dossier={dossier} parkCode={park.park_code} totalAlerts={allRecords.length} />
          </section>
        )}

        <section aria-labelledby="year-heading" className="mt-10">
          <h2 id="year-heading" className="mb-3 border-b border-rule-strong pb-2 text-lg font-semibold">
            Alert timeline
          </h2>
          <ParkTimeline records={allRecords} parkCode={park.park_code} now={now} />
        </section>

        {past.length > 0 && (
          <section aria-labelledby="past-heading" className="mt-10">
            <h2 id="past-heading" className="mb-3 border-b border-rule-strong pb-2 text-lg font-semibold">
              No longer posted
            </h2>
            <PastAlertTable records={past} parkCode={park.park_code} now={now} />
          </section>
        )}

        <section aria-labelledby="lookup-heading" className="mt-10 scroll-mt-6">
          <h2 id="lookup-heading" className="mb-3 border-b border-rule-strong pb-2 text-lg font-semibold">
            Posted on a date
          </h2>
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
