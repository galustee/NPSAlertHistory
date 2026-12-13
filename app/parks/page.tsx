import type { Metadata } from 'next'
import TitleBand from '@/app/components/TitleBand'
import ParkDirectory from '@/app/components/ParkDirectory'
import { getSiteIndex } from '@/lib/queries'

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
  const [{ parks }, { q }] = await Promise.all([getSiteIndex(), searchParams])
  return (
    <>
      <TitleBand title="Parks">
        <p className="tabular">
          All {parks.length.toLocaleString('en-US')} National Park Service units Landlog follows, from national parks
          to historic sites and trails.
        </p>
      </TitleBand>
      <main id="main" className="mx-auto max-w-5xl px-5 py-10 sm:px-8">
        <ParkDirectory parks={parks} initialQuery={typeof q === 'string' ? q.slice(0, 80) : ''} />
      </main>
    </>
  )
}
