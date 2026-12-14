import type { Metadata } from 'next'
import Link from 'next/link'
import TitleBand from '@/app/components/TitleBand'
import CoverageStrip from '@/app/components/CoverageStrip'
import { RECORD_START_DAY } from '@/lib/timeline'
import { formatDayKey } from '@/lib/time'

const title = 'Data and methods'
const description = 'How Landlog records National Park Service alerts, the gaps in the record, and how to download it.'

export const metadata: Metadata = {
  title,
  description,
  alternates: { canonical: '/data' },
  openGraph: { title, description, url: '/data', type: 'website' },
}

const REPO = 'https://github.com/galustee/NPSAlertHistory'

const DOWNLOADS: { href: string; label: string; what: string }[] = [
  { href: '/api/v1/parks', label: 'API', what: 'JSON for parks, alerts with every version, changes and search.' },
  { href: '/feeds/changes.xml', label: 'RSS', what: 'Every new alert and edit. Takes the same filters as the Changes page.' },
  { href: '/feeds/changes.json', label: 'JSON Feed', what: 'The same, as JSON Feed 1.1.' },
  { href: '/numbers/data/alerts-by-week.csv', label: 'alerts-by-week.csv', what: 'New alerts and edits per week, and new alerts by category.' },
  { href: '/numbers/data/hazards-by-month.csv', label: 'hazards-by-month.csv', what: 'New alerts per month mentioning each hazard.' },
  { href: '/numbers/data/versions-per-alert.csv', label: 'versions-per-alert.csv', what: 'How many alerts have each number of versions.' },
  { href: '/numbers/data/most-edited.csv', label: 'most-edited.csv', what: 'The 200 most-edited subjects, grouped by park and title.' },
  { href: '/numbers/data/parks.csv', label: 'parks.csv', what: 'Every park with alerts recorded: alerts, versions and alerts posted now.' },
  { href: '/numbers/data/posted-now-by-park.csv', label: 'posted-now-by-park.csv', what: 'Alerts posted now per park, with the most severe category.' },
]

export default function DataPage() {
  return (
    <>
      <TitleBand title={title} size="sm" />
      <main id="main" className="mx-auto max-w-5xl px-5 py-8 sm:px-8 *:max-w-3xl">
        <Section id="method" heading="How it is recorded">
          <p>
            A collector asks the <a href="https://www.nps.gov/subjects/developer/api-documentation.htm" rel="noopener noreferrer">NPS alerts API</a>{' '}
            for every park and stores each alert. When the title, text, category or link of an alert differs from the last
            copy stored, the new copy is kept as a new version. Nothing is rewritten: the wording on this site is the NPS
            wording.
          </p>
          <p>The record starts on {formatDayKey(RECORD_START_DAY)} at 11:54 PM Eastern time.</p>
        </Section>

        <Section id="times" heading="Two kinds of date">
          <dl className="space-y-3">
            <div>
              <dt className="font-semibold">NPS date</dt>
              <dd>
                The <code>lastIndexedDate</code> the API reports. It is a calendar date with no time of day, so it is
                never shown with one.
              </dd>
            </div>
            <div>
              <dt className="font-semibold">First seen, latest version seen</dt>
              <dd>
                When the collector captured the alert or version. The change itself happened at or before that moment,
                and the gap is as long as the time between two collector runs.
              </dd>
            </div>
          </dl>
        </Section>

        <Section id="coverage" heading="Collector runs">
          <p>
            The collector was meant to run every 15 minutes (96 times a day). Until December 13, 2026 it ran on GitHub
            Actions, which ran it far less often. This is GitHub&rsquo;s record of those runs; GitHub keeps run history
            from March 5 only. Since December 13 the collector runs from the database every 15 minutes.
          </p>
          <div className="border border-rule bg-surface p-4">
            <CoverageStrip />
          </div>
        </Section>

        <Section id="gaps" heading="Known gaps">
          <ul className="list-disc space-y-2 pl-5">
            <li>
              Before December 13, 2026 the collector ran between 1 and 40 times a day (above). An alert posted and taken
              down between two runs is missing, several edits between two runs count as one, and first-seen times from
              that period can be hours late.
            </li>
            <li>
              The removal time of an alert was not recorded before the current collector. For those alerts the site shows
              the last time a version was captured, as &ldquo;at least until&rdquo;.
            </li>
            <li>
              Alerts posted before the record began have no known start. Counts of new alerts date each alert by the NPS
              date of its first recorded version and leave out those dated before {formatDayKey(RECORD_START_DAY)}.
            </li>
            <li>
              The API sometimes re-sends an alert with identical text. Those copies are not counted as versions.
            </li>
          </ul>
        </Section>

        <Section id="downloads" heading="Downloads">
          <div className="border border-rule bg-surface">
            <table className="w-full border-collapse text-left text-base">
              <tbody>
                {DOWNLOADS.map((d) => (
                  <tr key={d.href} className="border-b border-rule align-baseline transition-colors last:border-b-0 hover:bg-paper-raised/45">
                    <th scope="row" className="whitespace-nowrap py-2.5 pl-4 pr-5 font-semibold">
                      {/* Route handlers, not pages: a plain link is right here. */}
                      {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
                      <a href={d.href} className="no-underline hover:underline">
                        {d.label}
                      </a>
                    </th>
                    <td className="py-2.5 pr-4 text-sm text-ink-muted">{d.what}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p>
            API reference: <a href={`${REPO}/blob/main/docs/api.md`} rel="noopener noreferrer">docs/api.md</a>. No key is
            needed. Source code: <a href={REPO} rel="noopener noreferrer">GitHub</a>.
          </p>
        </Section>

        <p className="mt-12 text-sm text-ink-muted">
          Landlog is not affiliated with the National Park Service. See also <Link href="/numbers">Numbers</Link>.
        </p>
      </main>
    </>
  )
}

function Section({ id, heading, children }: { id: string; heading: string; children: React.ReactNode }) {
  return (
    <section id={id} aria-labelledby={`${id}-heading`} className="mb-12 scroll-mt-6">
      <h2 id={`${id}-heading`} className="mb-3 border-b-2 border-rule-strong pb-2 text-2xl font-bold">
        {heading}
      </h2>
      <div className="space-y-3 text-[1.0625rem] leading-relaxed">{children}</div>
    </section>
  )
}
