import type { Metadata } from 'next'
import TitleBand from '@/app/components/TitleBand'
import { CAUSES } from '@/lib/causes'
import { RECORD_START_DAY } from '@/lib/timeline'
import { formatDayKey } from '@/lib/time'

const title = 'About'
const description = 'Where Landlog gets National Park Service alerts, how often it checks, and what the record is missing.'

export const metadata: Metadata = {
  title,
  description,
  alternates: { canonical: '/data' },
  openGraph: { title, description, url: '/data', type: 'website' },
}

export default function DataPage() {
  return (
    <>
      <TitleBand title={title} lines={['An independent record', 'of National Park Service', 'alerts']} />
      <main id="main" className="mx-auto max-w-[100rem] px-5 pb-6 pt-8 text-lg sm:px-8 *:max-w-[44rem]">
        <div className="space-y-4 leading-relaxed">
          <p>
            The National Park Service posts an alert when a road, trail or whole park closes, or when something there is
            dangerous. When the alert is over it disappears from nps.gov. Landlog keeps a copy, so you can still see what
            was posted at a park on a past day.
          </p>
          <p>
            The alerts come from the{' '}
            <a href="https://www.nps.gov/subjects/developer/api-documentation.htm" rel="noopener noreferrer">
              National Park Service alerts API
            </a>{' '}
            and the wording is copied exactly. The record starts on {formatDayKey(RECORD_START_DAY)}. Landlog is
            independent and not affiliated with the National Park Service.
          </p>
        </div>

        <h2 className="mb-3 mt-10 text-2xl font-bold tracking-[-0.02em]">How often it checks</h2>
        <div className="space-y-4 leading-relaxed">
          <p>
            Every 15 minutes since December 14, 2026. Before that it checked less often: about 24 times a day in March,
            down to two or three times a day by November and early December. An alert that went up and came down between
            two checks was never recorded.
          </p>
          <p>
            From January 2 to 8, 2026, it copied only the first 50 alerts NPS listed. The first full copy was on January 9,
            so that day looks busier on the chart than it was.
          </p>
        </div>

        <h2 className="mb-3 mt-10 text-2xl font-bold tracking-[-0.02em]">What the dates mean</h2>
        <div className="space-y-4 leading-relaxed">
          <p>
            NPS gives each alert a date but no time, and the date moves when the alert is edited. Landlog dates an alert by
            the first NPS date it recorded, or by the day it first saw the alert if that is earlier.
          </p>
          <p>
            Removal times are known only from December 14, 2026. For alerts taken down before then, the record shows the
            last change seen and not when the alert ended. On a park&apos;s page those bars have a broken end.
          </p>
          <p>
            Alerts that were already up on January 2, 2026 may have been posted long before. They are left out of the
            year chart.
          </p>
        </div>

        <h2 className="mb-3 mt-10 text-2xl font-bold tracking-[-0.02em]">What the colors mean</h2>
        <p className="leading-relaxed">
          NPS doesn&apos;t say what caused an alert, so Landlog reads it from the words: the title first, then the text. The first
          match counts, in this order: {CAUSES.map((c) => c.noun).join(', ')}. A notice that a building is closed for a
          holiday is never colored, and neither is an alert that matches nothing. Words can mislead, so a few alerts will
          be the wrong color.
        </p>
      </main>
    </>
  )
}
