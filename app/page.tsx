import type { Metadata } from 'next'
import TitleBand from '@/app/components/TitleBand'
import ParkDirectory from '@/app/components/ParkDirectory'
import { getParkDirectory } from '@/lib/queries'

// Rendered per request; data comes from the five-minute cache in lib/queries.ts.
export const dynamic = 'force-dynamic'

export const metadata: Metadata = { alternates: { canonical: '/' } }

export default async function Home() {
  const parks = await getParkDirectory()
  const withAlerts = parks.filter((p) => p.activeAlerts > 0).length
  const totalAlerts = parks.reduce((sum, p) => sum + p.activeAlerts, 0)

  return (
    <>
      <TitleBand title="The record of what the parks posted">
        <p>
          The National Park Service shows today&rsquo;s alerts. Landlog keeps every one, with each change to its
          wording, so you can see what was closed, when, and what NPS said about it.
        </p>
      </TitleBand>

      <main id="main" className="mx-auto max-w-5xl px-5 py-10 sm:px-8">
        <dl className="mb-12 grid grid-cols-2 border-y-2 border-rule-strong sm:grid-cols-3">
          <div className="border-r border-rule py-4 pr-4">
            <dt className="text-xs font-semibold uppercase tracking-wide text-ink-muted">Alerts posted now</dt>
            <dd className="mt-1 text-3xl font-bold tabular">{totalAlerts.toLocaleString('en-US')}</dd>
          </div>
          <div className="py-4 pl-4 sm:border-r sm:border-rule sm:pr-4">
            <dt className="text-xs font-semibold uppercase tracking-wide text-ink-muted">Parks with alerts</dt>
            <dd className="mt-1 text-3xl font-bold tabular">{withAlerts.toLocaleString('en-US')}</dd>
          </div>
          <div className="col-span-2 border-t border-rule py-4 sm:col-span-1 sm:border-t-0 sm:pl-4">
            <dt className="text-xs font-semibold uppercase tracking-wide text-ink-muted">Park units tracked</dt>
            <dd className="mt-1 text-3xl font-bold tabular">{parks.length.toLocaleString('en-US')}</dd>
          </div>
        </dl>

        <ParkDirectory parks={parks} />
      </main>
    </>
  )
}
