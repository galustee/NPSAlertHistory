import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import TitleBand from '@/app/components/TitleBand'
import CategoryBadge from '@/app/components/CategoryBadge'
import Timestamp from '@/app/components/Timestamp'
import DiffText from '@/app/components/DiffText'
import { getAlert } from '@/lib/queries'
import { alertPath, parkPath } from '@/lib/paths'
import { SITE_URL } from '@/lib/site'
import { formatInstantDay } from '@/lib/time'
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
    (n > 1 ? ` Landlog recorded ${n} wordings of this alert.` : '')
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
  const npsDates = versions.map((v) => v.npsDate).filter((d): d is string => !!d).sort()

  return (
    <>
      <TitleBand
        size="md"
        title={current.title}
        kicker={
          <Link href={parkPath(park.park_code)} className="text-band-ink/80 no-underline hover:underline">
            {park.name}
          </Link>
        }
      >
        <p className="tabular">
          {alert.isActive ? 'Posted now' : 'No longer posted'}
          {' · '}
          {total === 1 ? 'one wording' : `${total} wordings`} since {formatInstantDay(alert.firstSeenAt)}
        </p>
      </TitleBand>

      <main id="main" className="mx-auto max-w-5xl px-5 py-10 sm:px-8">
        <div className="grid gap-10 lg:grid-cols-[1fr_16rem]">
          <section aria-labelledby="current-heading">
            <h2 id="current-heading" className="mb-3 flex flex-wrap items-center gap-3 border-b-2 border-rule-strong pb-2 text-2xl font-bold">
              {alert.isActive ? 'Current wording' : 'Last recorded wording'}
              <CategoryBadge category={current.category} />
            </h2>
            <p className="whitespace-pre-line font-serif text-lg leading-relaxed">{current.description || current.title}</p>
          </section>

          <aside aria-label="Alert facts" className="text-sm">
            <dl className="divide-y divide-rule border-y-2 border-rule-strong">
              <Fact label="Status">{alert.isActive ? 'Posted now' : 'No longer posted'}</Fact>
              {alert.removedAt && (
                <Fact label="Taken down">
                  <Timestamp kind="seen" value={alert.removedAt} label="By" />
                </Fact>
              )}
              <Fact label="First seen">
                <Timestamp kind="seen" value={alert.firstSeenAt} label="" />
              </Fact>
              <Fact label="Wordings recorded">
                <span className="tabular">{total}</span>
              </Fact>
              {npsDates.length > 0 && (
                <Fact label="NPS dates">
                  <Timestamp kind="nps" value={npsDates[0]} label="" />
                  {npsDates.length > 1 && npsDates[npsDates.length - 1] !== npsDates[0] && (
                    <>
                      {' to '}
                      <Timestamp kind="nps" value={npsDates[npsDates.length - 1]} label="" />
                    </>
                  )}
                </Fact>
              )}
              {sourceUrl && (
                <Fact label="Source">
                  <a href={sourceUrl} rel="noopener noreferrer">
                    NPS.gov page
                  </a>
                </Fact>
              )}
            </dl>
          </aside>
        </div>

        <section aria-labelledby="history-heading" className="mt-14">
          <h2 id="history-heading" className="mb-1 text-2xl font-bold">
            Every wording
          </h2>
          <p className="mb-4 max-w-3xl text-sm text-ink-muted">
            Newest first. Each wording shows what changed from the one before it:{' '}
            <ins className="diff-add">added words</ins> and <del className="diff-del">removed words</del>. Copies that
            NPS re-dated without changing the text are not listed.
          </p>
          <ol className="border-t-2 border-rule-strong">
            {versions.map((v, i) => {
              const n = total - i
              const prev = versions[i + 1]
              const titleDiff = prev && prev.title !== v.title ? wordDiff(prev.title, v.title) : null
              const bodyDiff = prev ? wordDiff(prev.description, v.description) : null
              const stats = bodyDiff ? diffStats([...bodyDiff, ...(titleDiff ?? [])]) : null
              return (
                <li key={v.id} id={`v${n}`} className="scroll-mt-6 border-b border-rule py-5">
                  <div className="mb-2 flex flex-wrap items-baseline gap-x-4 gap-y-1 text-sm text-ink-muted">
                    <a href={`#v${n}`} className="font-semibold text-ink no-underline hover:underline">
                      Wording {n}
                    </a>
                    <Timestamp kind="seen" value={v.seenAt} />
                    {v.npsDate && <Timestamp kind="nps" value={v.npsDate} />}
                    {v.category !== prev?.category && prev && <CategoryBadge category={v.category} />}
                    {stats && (
                      <span className="tabular">
                        <span style={{ color: 'var(--diff-add)' }}>+{stats.added}</span>{' '}
                        <span style={{ color: 'var(--diff-del)' }}>−{stats.removed}</span> words
                      </span>
                    )}
                    {!prev && <span>First recorded wording</span>}
                  </div>
                  {titleDiff && (
                    <p className="mb-1 font-semibold">
                      <DiffText segments={titleDiff} />
                    </p>
                  )}
                  <p className="max-w-3xl whitespace-pre-line font-serif leading-relaxed">
                    {bodyDiff ? <DiffText segments={bodyDiff} /> : v.description}
                  </p>
                </li>
              )
            })}
          </ol>
        </section>

        <section aria-labelledby="cite-heading" className="mt-14 border-t-2 border-rule-strong pt-4">
          <h2 id="cite-heading" className="mb-2 text-lg font-bold">
            Cite this alert
          </h2>
          <p className="max-w-3xl bg-paper-raised p-4 font-serif text-sm leading-relaxed">
            National Park Service, &ldquo;{current.title},&rdquo; alert for {park.name}, first seen{' '}
            {formatInstantDay(alert.firstSeenAt)}. Recorded by Landlog: {permalink}
          </p>
          <p className="mt-3 max-w-3xl text-sm text-ink-muted">
            Link to one wording by adding its number, for example{' '}
            <a href={`#v${total}`} className="break-all">
              {permalink}#v{total}
            </a>
            . First-seen times are when Landlog captured a wording; the change was made at or before then. Early in
            2026 the collector ran less often, so those times can lag the real change by hours.
          </p>
        </section>
      </main>
    </>
  )
}

function Fact({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="py-2.5">
      <dt className="text-xs font-semibold uppercase tracking-wide text-ink-muted">{label}</dt>
      <dd className="mt-0.5">{children}</dd>
    </div>
  )
}
