import type { Metadata } from 'next'
import TitleBand from '@/app/components/TitleBand'
import { RECORD_START_DAY } from '@/lib/timeline'
import { formatDayKey } from '@/lib/time'

const title = 'About'
const description = 'Independent archive of National Park Service alerts.'

export const metadata: Metadata = {
  title,
  description,
  alternates: { canonical: '/data' },
  openGraph: { title, description, url: '/data', type: 'website' },
}

export default function DataPage() {
  return (
    <>
      <TitleBand title={title} />
      <main id="main" className="mx-auto max-w-5xl px-5 py-6 sm:px-8 *:max-w-2xl">
        <div className="space-y-4 text-[0.975rem] leading-relaxed text-ink">
          <p>
            Landlog archives verbatim alerts from the{' '}
            <a href="https://www.nps.gov/subjects/developer/api-documentation.htm" rel="noopener noreferrer">
              National Park Service alerts API
            </a>
            , recording changes in title, text, category, or link as separate versions. Coverage starts{' '}
            {formatDayKey(RECORD_START_DAY)}.
          </p>
          <p className="text-sm text-ink-muted">
            Check frequency has varied over time, so brief alerts or multiple edits between checks may not appear
            individually. Landlog is an independent project and is not affiliated with the National Park Service.
          </p>
        </div>
      </main>
    </>
  )
}
