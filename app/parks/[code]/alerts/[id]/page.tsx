import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound, permanentRedirect } from 'next/navigation'
import Overbar from '@/app/components/Overbar'
import TitleBand from '@/app/components/TitleBand'
import VersionList from '@/app/components/VersionList'
import type { AlertRecord } from '@/lib/alert-history'
import { titleStem } from '@/lib/title-stem'
import { getAlert, getPark } from '@/lib/queries'
import { alertPath, alertSlug, parkPath } from '@/lib/paths'
import { formatShortDay } from '@/lib/time'
import { firstNpsDay, postedDay } from '@/lib/timeline'
import { alertIdSchema, parkCodeSchema, safeExternalUrl } from '@/lib/validation'

// Rendered per request; data comes from the shared copy in lib/archive.ts.
export const dynamic = 'force-dynamic'

type Params = { params: Promise<{ code: string; id: string }> }

async function load(code: string, rawId: string) {
  const id = decodeURIComponent(rawId)
  if (!parkCodeSchema.safeParse(code).success || !alertIdSchema.safeParse(id).success) return null
  return getAlert(code, id)
}

function excerpt(text: string, max = 180): string {
  const t = text.replace(/\s+/g, ' ').trim()
  return t.length <= max ? t : t.slice(0, max - 1).replace(/\s+\S*$/, '') + '…'
}

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const { code, id } = await params
  const data = await load(code, id)
  if (!data) return { title: 'Alert not found', robots: { index: false } }
  const { park, alert } = data
  const title = `${alert.current.title}: ${park.name}`
  const n = alert.versions.length
  const description =
    excerpt(alert.current.description || alert.current.title) +
    (n > 1 ? ` ${n} versions recorded.` : '')
  const url = alertPath(park.park_code, alert.npsAlertId, alert.current.title)
  return {
    title,
    description,
    alternates: { canonical: url },
    openGraph: { title, description, url, type: 'article' },
  }
}

export default async function AlertPage({ params }: Params) {
  const { code, id } = await params
  const data = await load(code, id)
  if (!data) notFound()
  const { park, alert } = data
  const canonicalSlug = alertSlug(alert.npsAlertId, alert.current.title)
  if (decodeURIComponent(id) !== canonicalSlug) {
    permanentRedirect(alertPath(park.park_code, alert.npsAlertId, alert.current.title))
  }

  const { current, versions } = alert
  const sourceUrl = safeExternalUrl(current.url)
  const stem = titleStem(current.title)
  const all = await getPark(park.park_code)
  const others = [...(all?.current ?? []), ...(all?.past ?? [])]
    .filter((a) => a.npsAlertId !== alert.npsAlertId && titleStem(a.current.title) === stem)
    .map((a) => ({ alert: a, day: posted(a) }))
    .sort((a, b) => b.day.localeCompare(a.day))

  return (
    <>
      <TitleBand
        title={current.title}
        kicker={
          <Link href={parkPath(park.park_code)} className="text-ink-muted hover:text-ink">
            {park.name}
          </Link>
        }
      />

      <main id="main" className="mx-auto max-w-7xl px-5 py-7 sm:px-8">
        <div className="grid gap-x-14 gap-y-10 lg:grid-cols-[1.75fr_1fr] lg:items-start">
          <section aria-label={alert.isActive ? 'Current text' : 'Last recorded text'} className="border border-rule bg-surface">
            <Overbar category={current.category}>{alert.isActive ? 'Posted now' : 'No longer posted'}</Overbar>
            <p className="max-w-3xl whitespace-pre-line px-5 py-5 font-serif text-lg leading-relaxed">{current.description || current.title}</p>
          </section>

          <div>
            <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-2">
              <dt className="text-ink-muted">Posted</dt>
              <dd>{shortDay(posted(alert))}</dd>
              {versions.length > 1 && (
                <>
                  <dt className="text-ink-muted">Last changed</dt>
                  <dd>{formatShortDay(current.seenAt)}</dd>
                </>
              )}
              {!alert.isActive && (
                <>
                  <dt className="text-ink-muted">Came down</dt>
                  <dd>{alert.removedAt ? formatShortDay(alert.removedAt) : 'Before December 14, not recorded'}</dd>
                </>
              )}
              {sourceUrl && (
                <>
                  <dt className="text-ink-muted">Source</dt>
                  <dd>
                    <a href={sourceUrl} rel="noopener noreferrer">
                      nps.gov
                    </a>
                  </dd>
                </>
              )}
            </dl>

            {others.length > 0 && (
              <section aria-labelledby="others-heading" className="mt-8">
                <h2 id="others-heading" className="border-b border-rule-strong pb-2 text-lg font-semibold leading-tight">
                  Also posted
                </h2>
                <ul className="divide-y divide-rule border-b border-rule">
                  {others.slice(0, 10).map(({ alert: a, day }) => (
                    <li key={a.npsAlertId} className="flex items-baseline justify-between gap-4 py-2">
                      <Link href={alertPath(park.park_code, a.npsAlertId, a.current.title)} className="min-w-0 truncate no-underline hover:underline">
                        {a.current.title}
                      </Link>
                      <span className="shrink-0 text-sm text-ink-muted">{shortDay(day)}</span>
                    </li>
                  ))}
                </ul>
              </section>
            )}
          </div>
        </div>

        {versions.length > 1 && (
          <section aria-labelledby="history-heading" className="mt-12 max-w-4xl">
            <h2 id="history-heading" className="border-b border-rule-strong pb-2 text-lg font-semibold leading-tight">
              How the wording changed
            </h2>
            <VersionList versions={versions} />
          </section>
        )}
      </main>
    </>
  )
}

function posted(a: AlertRecord) {
  return postedDay(a.firstSeenAt, firstNpsDay(a))
}

function shortDay(day: string) {
  return formatShortDay(day + 'T17:00:00Z')
}
