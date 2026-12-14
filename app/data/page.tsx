import type { Metadata } from 'next'
import TitleBand from '@/app/components/TitleBand'
import CoverageStrip from '@/app/components/CoverageStrip'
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
            , recording every change in title, text, category, or link as a separate version. Coverage starts{' '}
            {formatDayKey(RECORD_START_DAY)}.
          </p>
          <p className="text-sm text-ink-muted">
            Landlog is an independent project and is not affiliated with the National Park Service.
          </p>
        </div>

        <section id="coverage" aria-labelledby="coverage-heading" className="mt-10 scroll-mt-6">
          <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2 border-b border-rule-strong pb-2">
            <h2 id="coverage-heading" className="text-base font-semibold">
              Collector runs per day
            </h2>
            <span className="font-mono text-xs text-ink-muted">15-min polling from Dec 13, 2026</span>
          </div>
          <div className="border border-rule bg-surface p-4">
            <CoverageStrip />
          </div>
        </section>
      </main>
    </>
  )
}
