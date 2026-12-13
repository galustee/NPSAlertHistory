import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import TitleBand from '@/app/components/TitleBand'
import CategoryBadge, { Overbar } from '@/app/components/CategoryBadge'
import Timestamp from '@/app/components/Timestamp'
import DiffText from '@/app/components/DiffText'
import { getAlert } from '@/lib/queries'
import { alertPath, parkPath } from '@/lib/paths'
import { SITE_URL } from '@/lib/site'
import { formatInstant, formatInstantDay } from '@/lib/time'
import { versionLanes } from '@/lib/version-lanes'
import VersionStrip from '@/app/components/VersionStrip'
import { alertIdSchema, parkCodeSchema, safeExternalUrl } from '@/lib/validation'
import { diffStats, wordDiff } from '@/lib/word-diff'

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

  const lanes = total > 2 ? versionLanes(versions) : []

  return (
    <>
      <TitleBand
        size="md"
        title={current.title}
        kicker={
          <Link href={parkPath(park.park_code)} className="text-band-ink/85">
            {park.name}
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
        <section aria-labelledby="current-heading" className="border border-rule">
          <Overbar category={current.category}>{alert.isActive ? 'posted now' : 'no longer posted'}</Overbar>
          <div className="px-5 pb-5 pt-3">
            <h2 id="current-heading" className="sr-only">
              {alert.isActive ? 'Current text' : 'Last recorded text'}
            </h2>
            <p className="whitespace-pre-line font-serif text-lg leading-relaxed">{current.description || current.title}</p>
            <p className="mt-4 flex flex-wrap gap-x-2 text-sm text-ink-muted">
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
                  <a href={sourceUrl} rel="noopener noreferrer">
                    Source on NPS.gov
                  </a>
                </>
              )}
            </p>
          </div>
        </section>

        {total > 1 && (
          <section aria-labelledby="history-heading" className="mt-12">
            <h2 id="history-heading" className="mb-3 border-b-2 border-rule-strong pb-2 text-2xl font-bold">
              {total} versions
            </h2>
            {lanes.length > 0 && <VersionStrip lanes={lanes} start={alert.firstSeenAt} end={alert.isActive ? nowIso() : current.seenAt} />}
            <p className="mb-2 text-sm text-ink-muted">
              Newest first. Open a version to see what changed: <ins className="diff-add">added</ins>, <del className="diff-del">removed</del>.
            </p>
            <ol className="border-t border-rule">
              {versions.map((v, i) => {
                const n = total - i
                const prev = versions[i + 1]
                const titleDiff = prev && prev.title !== v.title ? wordDiff(prev.title, v.title) : null
                const bodyDiff = prev ? wordDiff(prev.description, v.description) : null
                const stats = bodyDiff ? diffStats([...bodyDiff, ...(titleDiff ?? [])]) : null
                return (
                  <li key={v.id} id={`v${n}`} className="scroll-mt-6 border-b border-rule">
                    <details open={i === 0}>
                      <summary className="flex min-h-11 flex-wrap items-center gap-x-3 py-2 text-sm">
                        <span className="font-semibold">Version {n}</span>
                        <time dateTime={new Date(v.seenAt).toISOString()} className="text-ink-muted tabular">
                          {formatInstant(v.seenAt)}
                        </time>
                        {stats ? (
                          <span className="tabular text-ink-muted">
                            +{stats.added} −{stats.removed} words{titleDiff ? ', new title' : ''}
                          </span>
                        ) : (
                          <span className="text-ink-muted">First recorded</span>
                        )}
                      </summary>
                      <div className="pb-5 pl-[1.1em]">
                        <p className="mb-2 flex flex-wrap gap-x-2 text-sm text-ink-muted">
                          {v.npsDate && <Timestamp kind="nps" value={v.npsDate} />}
                          {prev && v.category !== prev.category && (
                            <>
                              <span aria-hidden="true">·</span> Category now <CategoryBadge category={v.category} />
                            </>
                          )}
                          <span aria-hidden="true">·</span>
                          <a href={`#v${n}`}>Link to this version</a>
                        </p>
                        {titleDiff && (
                          <p className="mb-1 font-semibold">
                            <DiffText segments={titleDiff} />
                          </p>
                        )}
                        <p className="whitespace-pre-line font-serif leading-relaxed">
                          {bodyDiff ? <DiffText segments={bodyDiff} /> : v.description}
                        </p>
                        {bodyDiff && (
                          <details className="mt-3 text-sm">
                            <summary className="min-h-11 py-2 text-ink-muted sm:min-h-0">Text of version {n} as published</summary>
                            <p className="mt-1 font-semibold">{v.title}</p>
                            <p className="mt-1 whitespace-pre-line font-serif text-base leading-relaxed">{v.description}</p>
                          </details>
                        )}
                      </div>
                    </details>
                  </li>
                )
              })}
            </ol>
          </section>
        )}

        <section aria-labelledby="cite-heading" className="mt-12">
          <h2 id="cite-heading" className="mb-2 text-lg font-bold">
            Cite
          </h2>
          <p className="bg-paper-raised p-4 font-serif text-sm leading-relaxed">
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
