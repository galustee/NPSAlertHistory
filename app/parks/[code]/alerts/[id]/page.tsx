import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import TitleBand from '@/app/components/TitleBand'
import { Overbar } from '@/app/components/CategoryBadge'
import Timestamp from '@/app/components/Timestamp'
import AlertHistoryViewer from '@/app/components/AlertHistoryViewer'
import CopyCitationButton from '@/app/components/CopyCitationButton'
import { getAlert } from '@/lib/queries'
import { alertPath, parkPath } from '@/lib/paths'
import { SITE_URL } from '@/lib/site'
import { formatInstantDay } from '@/lib/time'
import { versionLanes } from '@/lib/version-lanes'
import { alertIdSchema, parkCodeSchema, safeExternalUrl } from '@/lib/validation'

// Rendered per request; data comes from the five-minute cache in lib/queries.ts.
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
  const url = alertPath(park.park_code, alert.npsAlertId)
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
  const { current, versions } = alert
  const total = versions.length
  const sourceUrl = safeExternalUrl(current.url)
  const permalink = SITE_URL + alertPath(park.park_code, alert.npsAlertId)
  const citation = `National Park Service, "${current.title}," alert for ${park.name}, first seen ${formatInstantDay(alert.firstSeenAt)}. Recorded by Landlog: ${permalink}`

  const lanes = total > 2 ? versionLanes(versions) : []

  return (
    <>
      <TitleBand
        size="md"
        title={current.title}
        kicker={
          <Link href={parkPath(park.park_code)} className="text-band-ink/85 no-underline hover:text-band-ink hover:underline">
            ← {park.name}
          </Link>
        }
      >
        <p className="tabular">
          {alert.isActive ? 'Posted now' : 'No longer posted'}
          {' · '}
          {total === 1 ? '1 version' : `${total} versions`} since {formatInstantDay(alert.firstSeenAt)}
        </p>
      </TitleBand>

      <main id="main" className="mx-auto max-w-5xl px-5 py-8 sm:px-8 *:max-w-3xl">
        <section aria-labelledby="current-heading" className="border border-rule bg-surface shadow-[0_1px_0_rgba(25,26,23,0.04)]">
          <Overbar category={current.category}>{alert.isActive ? 'posted now' : 'no longer posted'}</Overbar>
          <div className="px-5 pb-5 pt-4">
            <h2 id="current-heading" className="sr-only">
              {alert.isActive ? 'Current text' : 'Last recorded text'}
            </h2>
            <p className="whitespace-pre-line font-serif text-lg leading-relaxed">{current.description || current.title}</p>
            <p className="mt-4 flex flex-wrap items-center gap-x-2.5 gap-y-1 border-t border-rule/70 pt-3 text-sm text-ink-muted">
              <Timestamp kind="seen" value={current.seenAt} label={total > 1 ? 'Version seen' : 'First seen'} />
              {current.npsDate && (
                <>
                  <span aria-hidden="true">·</span>
                  <Timestamp kind="nps" value={current.npsDate} />
                </>
              )}
              {sourceUrl && (
                <>
                  <span aria-hidden="true">·</span>
                  <a href={sourceUrl} rel="noopener noreferrer" className="text-ink-muted hover:text-ink">
                    Official NPS.gov notice ↗
                  </a>
                </>
              )}
            </p>
          </div>
        </section>

        {total > 1 && (
          <section aria-labelledby="history-heading" className="mt-12">
            <h2 id="history-heading" className="mb-4 border-b-2 border-rule-strong pb-2 text-2xl font-bold">
              {total} versions
            </h2>
            <AlertHistoryViewer
              versions={versions}
              lanes={lanes}
              start={alert.firstSeenAt}
              end={alert.isActive ? nowIso() : current.seenAt}
            />
          </section>
        )}

        <section aria-labelledby="cite-heading" className="mt-12">
          <div className="mb-2 flex items-center justify-between gap-3">
            <h2 id="cite-heading" className="text-lg font-bold">
              Cite
            </h2>
            <CopyCitationButton text={citation} />
          </div>
          <p className="border border-rule bg-paper-raised/70 p-4 font-serif text-sm leading-relaxed">
            National Park Service, &ldquo;{current.title},&rdquo; alert for {park.name}, first seen{' '}
            {formatInstantDay(alert.firstSeenAt)}. Recorded by Landlog: {permalink}
          </p>
          <p className="mt-3 text-sm text-ink-muted">
            Times are when Landlog captured a version, in US Eastern time. The change was made at or before then.
          </p>
        </section>
      </main>
    </>
  )
}

function nowIso() {
  return new Date().toISOString()
}
