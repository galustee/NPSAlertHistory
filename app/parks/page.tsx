import type { Metadata } from 'next'
import TitleBand from '@/app/components/TitleBand'
import ParkDirectory from '@/app/components/ParkDirectory'
import { redirect } from 'next/navigation'
import { getSiteIndex } from '@/lib/queries'
import { getParkGeo } from '@/lib/park-locations'
import { foldName } from '@/lib/park-names'
import { parkPath } from '@/lib/paths'

// Rendered per request; data comes from the shared copy in lib/archive.ts.
export const dynamic = 'force-dynamic'

const title = 'All National Park Service units'
const description =
  'Every park, monument, historic site, seashore and trail that publishes NPS alerts, with how many alerts each has posted now.'

export const metadata: Metadata = {
  title,
  description,
  alternates: { canonical: '/parks' },
  openGraph: { title, description, url: '/parks', type: 'website' },
}

export default async function ParksPage({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const [{ parks }, geo, { q }] = await Promise.all([getSiteIndex(), getParkGeo(), searchParams])
  // A name picked from the home page suggestions goes straight to the park.
  const query = typeof q === 'string' ? foldName(q) : ''
  const exact = query ? parks.filter((p) => foldName(p.name) === query || p.code === query) : []
  if (exact.length === 1) redirect(parkPath(exact[0].code))

  const statesByCode: Record<string, string> = {}
  for (const [code, loc] of geo) {
    if (loc.states) statesByCode[code] = loc.states
  }
  const activeUnits = parks.filter((p) => p.activeAlerts > 0).length

  return (
    <>
      <TitleBand title="Parks">
        <p>
          {activeUnits} have alerts posted now.{' '}
          <span className="ml-3 hidden flex-wrap items-center gap-4 sm:inline-flex">
            {(['closure', 'danger', 'caution', 'info'] as const).map((k) => (
              <span key={k} className="inline-flex items-center gap-1.5 capitalize">
                <span aria-hidden="true" className="h-2.5 w-2.5 rounded-full" style={{ background: `var(--cat-${k})` }} />
                {k}
              </span>
            ))}
          </span>
        </p>
      </TitleBand>
      <main id="main" className="mx-auto max-w-7xl px-5 py-6 sm:px-8">
        <ParkDirectory parks={parks} statesByCode={statesByCode} initialQuery={typeof q === 'string' ? q.slice(0, 80) : ''} />
      </main>
    </>
  )
}
