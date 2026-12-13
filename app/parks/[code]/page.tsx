import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import TitleBand from '@/app/components/TitleBand'
import AlertCard from '@/app/components/AlertCard'
import Link from 'next/link'
import { alertPath } from '@/lib/paths'
import ParkTimeline from '@/app/components/ParkTimeline'
import DateLookupForm from '@/app/components/DateLookupForm'
import { getPark } from '@/lib/queries'
import { parkCodeSchema } from '@/lib/validation'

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
          {current.length} posted now · {stats.recorded} recorded
          {stats.mostEdited && (
            <>
              {' · most edited: '}
              <Link href={alertPath(park.park_code, stats.mostEdited.npsAlertId)} className="text-band-ink">
                {stats.mostEdited.current.title}
              </Link>{' '}
              ({stats.mostEdited.versions.length} versions)
            </>
          )}
        </p>
        <p className="mt-2 text-sm">
          <a href={`https://www.nps.gov/${park.park_code}/planyourvisit/conditions.htm`} rel="noopener noreferrer" className="text-band-ink">
            NPS.gov conditions
          </a>
          {' · '}
          <Link href={`/changes?park=${park.park_code}`} className="text-band-ink">
            Changes
          </Link>
          {' · '}
          <a href={`/feeds/changes.xml?park=${park.park_code}`} className="text-band-ink">
            RSS
          </a>
        </p>
      </TitleBand>

      <main id="main" className="mx-auto max-w-5xl px-5 py-10 sm:px-8">
        <section aria-labelledby="year-heading" className="mb-14">
          <div className="mb-3 flex flex-wrap items-baseline justify-between gap-3 border-b-2 border-rule-strong pb-2">
            <h2 id="year-heading" className="text-2xl font-bold">
              Past 12 months
            </h2>
          </div>
          <ParkTimeline records={[...current, ...past]} parkCode={park.park_code} now={nowIso()} />
        </section>

        <section aria-labelledby="lookup-heading" className="mb-14 border-y-2 border-rule-strong py-5">
          <h2 id="lookup-heading" className="mb-3 text-lg font-bold">
            Posted on a date
          </h2>
          <DateLookupForm parkCode={park.park_code} />
        </section>

        <section aria-labelledby="current-heading">
          <h2 id="current-heading" className="mb-3 text-2xl font-bold">
            Posted now
          </h2>
          {current.length === 0 ? (
            <p className="border-t-2 border-rule-strong py-6 text-ink-muted">None.</p>
          ) : (
            <div>
              {current.map((alert) => (
                <AlertCard key={alert.npsAlertId} alert={alert} parkCode={park.park_code} />
              ))}
            </div>
          )}
        </section>

        {past.length > 0 && (
          <section aria-labelledby="past-heading" className="mt-14">
            <h2 id="past-heading" className="mb-3 text-2xl font-bold">
              No longer posted
            </h2>

            <div>
              {past.map((alert) => (
                <AlertCard key={alert.npsAlertId} alert={alert} parkCode={park.park_code} />
              ))}
            </div>
          </section>
        )}

      </main>
    </>
  )
}

function nowIso(): string {
  return new Date().toISOString()
}
