import type { Metadata } from 'next'
import Link from 'next/link'
import TitleBand from '@/app/components/TitleBand'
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
  { href: '/insights/data/new-alerts-by-week', label: 'new-alerts-by-week.csv', what: 'Count of new alerts per week, by category.' },
  { href: '/insights/data/longest-posted', label: 'longest-posted.csv', what: 'The 100 alerts posted now that were first seen earliest.' },
  { href: '/insights/data/most-edited', label: 'most-edited.csv', what: 'The 100 alerts with the most versions.' },
  { href: '/insights/data/busiest-parks', label: 'busiest-parks.csv', what: 'Every park with alerts recorded, versions and alerts posted now.' },
]

export default function DataPage() {
  return (
    <>
      <TitleBand title={title} />
      <main id="main" className="mx-auto max-w-3xl px-5 py-10 sm:px-8">
        <Section id="method" heading="How it is recorded">
          <p>
            A collector asks the <a href="https://www.nps.gov/subjects/developer/api-documentation.htm" rel="noopener noreferrer">NPS alerts API</a>{' '}
            for every park and stores each alert. When the title, text, category or link of an alert differs from the last
            copy stored, the new copy is kept as a new version. Nothing is rewritten: the wording on this site is the NPS
            wording.
          </p>
          <p>The record starts on {formatDayKey(RECORD_START_DAY)}.</p>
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

        <Section id="gaps" heading="Known gaps">
          <ul className="list-disc space-y-2 pl-5">
            <li>
              Until December 13, 2026 the collector ran on a GitHub Actions schedule set to every 15 minutes, which GitHub
              ran far less often: about 24 times a day in March, and about twice a day by December. An alert posted and
              taken down between two runs is missing, and first-seen times from that period can be hours late. Since
              December 13 it runs every 15 minutes from the database.
            </li>
            <li>
              The removal time of an alert was not recorded before the current collector. For those alerts the site shows
              the last time a version was captured, as &ldquo;at least until&rdquo;.
            </li>
            <li>
              Alerts already posted on {formatDayKey(RECORD_START_DAY)} began before the record. Their start is unknown
              and they are left out of the weekly counts.
            </li>
            <li>
              The API sometimes re-sends an alert with identical text. Those copies are not counted as versions.
            </li>
          </ul>
        </Section>

        <Section id="downloads" heading="Downloads">
          <table className="w-full text-left text-base">
            <tbody>
              {DOWNLOADS.map((d) => (
                <tr key={d.href} className="border-b border-rule align-baseline">
                  <th scope="row" className="whitespace-nowrap py-2 pr-5 font-semibold">
                    {/* Route handlers, not pages: a plain link is right here. */}
                    {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
                    <a href={d.href}>{d.label}</a>
                  </th>
                  <td className="py-2 text-ink-muted">{d.what}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p>
            API reference: <a href={`${REPO}/blob/main/docs/api.md`} rel="noopener noreferrer">docs/api.md</a>. No key is
            needed. Source code: <a href={REPO} rel="noopener noreferrer">GitHub</a>.
          </p>
        </Section>

        <p className="mt-12 text-sm text-ink-muted">
          Landlog is not affiliated with the National Park Service. See also <Link href="/insights">Insights</Link>.
        </p>
      </main>
    </>
  )
}

function Section({ id, heading, children }: { id: string; heading: string; children: React.ReactNode }) {
  return (
    <section aria-labelledby={`${id}-heading`} className="mb-12">
      <h2 id={`${id}-heading`} className="mb-3 border-b-2 border-rule-strong pb-2 text-2xl font-bold">
        {heading}
      </h2>
      <div className="space-y-3 text-[1.0625rem] leading-relaxed">{children}</div>
    </section>
  )
}
