import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import TitleBand from '@/app/components/TitleBand'
import AlertCard from '@/app/components/AlertCard'
import OpenAlertFromQuery from '@/app/components/OpenAlertFromQuery'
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
    alternates: { canonical: `/parks/${code}` },
    openGraph: { title, description, url: `/parks/${code}`, type: 'website' },
  }
}

export default async function ParkPage({ params }: Params) {
  const { code } = await params
  const data = await load(code)
  if (!data) notFound()
  const { park, current, past } = data

  return (
    <>
      <TitleBand title={park.name} kicker={park.designation}>
        <p className="tabular">
          {current.length === 0
            ? 'No alerts posted now.'
            : `${current.length} ${current.length === 1 ? 'alert' : 'alerts'} posted now`}
          {past.length > 0 && `, ${past.length} no longer posted`}
          {'. '}
          <a href={`https://www.nps.gov/${park.park_code}/planyourvisit/conditions.htm`} rel="noopener noreferrer" className="text-band-ink">
            Current conditions on NPS.gov
          </a>
        </p>
      </TitleBand>

      <main id="main" className="mx-auto max-w-5xl px-5 py-10 sm:px-8">
        <OpenAlertFromQuery />

        <section aria-labelledby="current-heading">
          <h2 id="current-heading" className="mb-3 text-2xl font-bold">
            Posted now
          </h2>
          {current.length === 0 ? (
            <p className="border-t-2 border-rule-strong py-6 text-ink-muted">
              NPS lists no alerts for this park right now.
            </p>
          ) : (
            <div>
              {current.map((alert) => (
                <AlertCard key={alert.npsAlertId} alert={alert} />
              ))}
            </div>
          )}
        </section>

        {past.length > 0 && (
          <section aria-labelledby="past-heading" className="mt-14">
            <h2 id="past-heading" className="mb-1 text-2xl font-bold">
              No longer posted
            </h2>
            <p className="mb-3 text-sm text-ink-muted">
              Alerts NPS has taken down, newest first, with the last wording Landlog recorded.
            </p>
            <div>
              {past.map((alert) => (
                <AlertCard key={alert.npsAlertId} alert={alert} />
              ))}
            </div>
          </section>
        )}

        <aside className="mt-14 border-t-2 border-rule-strong pt-4 text-sm text-ink-muted">
          <h2 className="mb-1 font-semibold text-ink">About these times</h2>
          <p className="max-w-3xl">
            &ldquo;NPS date&rdquo; is the date the Park Service attaches to an alert; it has no time of day.
            &ldquo;First seen&rdquo; is when Landlog&rsquo;s collector first captured a wording, so the change was made
            at or before that moment. Times are US Eastern unless marked otherwise.
          </p>
        </aside>
      </main>
    </>
  )
}
