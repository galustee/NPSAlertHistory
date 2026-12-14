import type { Metadata } from 'next'
import TitleBand from '@/app/components/TitleBand'
import ParkDirectory from '@/app/components/ParkDirectory'
import { redirect } from 'next/navigation'
import { getSiteIndex } from '@/lib/queries'
import { getParkGeo } from '@/lib/park-locations'
import { parkPath } from '@/lib/paths'

// Rendered per request; data comes from the five-minute cache in lib/queries.ts.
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
  const query = typeof q === 'string' ? q.trim().toLowerCase() : ''
  const exact = query ? parks.filter((p) => p.name.toLowerCase() === query || p.code === query) : []
  if (exact.length === 1) redirect(parkPath(exact[0].code))

  const statesByCode: Record<string, string> = {}
  for (const [code, loc] of geo) {
    if (loc.states) statesByCode[code] = loc.states
  }

  return (
    <>
      <TitleBand title="Parks" size="sm">
        <p className="tabular">{parks.length.toLocaleString('en-US')} National Park Service units</p>
      </TitleBand>
      <main id="main" className="mx-auto max-w-5xl px-5 py-6 sm:px-8">
        <ParkDirectory parks={parks} statesByCode={statesByCode} initialQuery={typeof q === 'string' ? q.slice(0, 80) : ''} />
      </main>
    </>
  )
}
