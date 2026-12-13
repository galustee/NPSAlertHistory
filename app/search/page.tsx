import type { Metadata } from 'next'
import Link from 'next/link'
import TitleBand from '@/app/components/TitleBand'
import CategoryBadge from '@/app/components/CategoryBadge'
import { searchAlerts, type SearchHit } from '@/lib/queries'
import { alertPath, parkPath } from '@/lib/paths'
import { snippet } from '@/lib/snippet'
import { dayKey, formatInstantDay } from '@/lib/time'
import MonthCounts from '@/app/components/MonthCounts'
import { firstNpsDay, monthsBetween, postedDay, RECORD_START_DAY } from '@/lib/timeline'

// Rendered per request; data comes from the five-minute cache in lib/queries.ts.
export const dynamic = 'force-dynamic'

type Props = { searchParams: Promise<{ q?: string | string[] }> }

function readQuery(raw: string | string[] | undefined): string {
  const q = (Array.isArray(raw) ? raw[0] : raw) ?? ''
  return q.replace(/\s+/g, ' ').trim().slice(0, 100)
}

export async function generateMetadata({ searchParams }: Props): Promise<Metadata> {
  const q = readQuery((await searchParams).q)
  return {
    title: q ? `“${q}” in park alerts` : 'Search park alerts',
    description: 'Search every wording of every National Park Service alert Landlog has recorded.',
    alternates: { canonical: '/search' },
    robots: q ? { index: false, follow: true } : undefined,
  }
}

const EXAMPLES = ['rockfall', 'bear activity', 'staffing', 'government shutdown', 'road closed']

export default async function SearchPage({ searchParams }: Props) {
  const q = readQuery((await searchParams).q)
  const hits = q.length >= 2 ? await searchAlerts(q) : null
  const shown = hits?.slice(0, 200) ?? []
  const months = monthsBetween(RECORD_START_DAY.slice(0, 7), dayKey(new Date()).slice(0, 7))
  const byMonth = months.map(() => 0)
  for (const h of hits ?? []) {
    const i = months.indexOf(postedDay(h.alert.firstSeenAt, firstNpsDay(h.alert)).slice(0, 7))
    if (i >= 0) byMonth[i]++
  }

  return (
    <>
      <TitleBand title="Search" size="sm" />

      <main id="main" className="mx-auto max-w-4xl px-5 py-6 sm:px-8">
        <form action="/search" role="search" className="flex max-w-2xl gap-2">
          <label htmlFor="q" className="sr-only">
            Words or phrase
          </label>
          <input
            id="q"
            name="q"
            type="search"
            defaultValue={q}
            minLength={2}
            maxLength={100}
            placeholder="Word or phrase"
            className="block min-h-11 w-full rounded-none border-2 border-rule-strong bg-paper-raised px-3 text-base text-ink placeholder:text-ink-muted"
          />
          <button type="submit" className="min-h-11 bg-band px-4 font-semibold text-band-ink">
            Search
          </button>
        </form>
        <p className="mt-2 text-sm text-ink-muted">
          Exact phrase, any version, including removed alerts. Try{' '}
          {EXAMPLES.map((ex, i) => (
            <span key={ex}>
              <Link href={`/search?q=${encodeURIComponent(ex)}`}>{ex}</Link>
              {i < EXAMPLES.length - 1 ? ', ' : '.'}
            </span>
          ))}
        </p>

        {hits && (
          <section aria-labelledby="results-heading" className="mt-10">
            <h2 id="results-heading" className="border-b border-rule-strong pb-2 text-lg font-bold tabular" aria-live="polite">
              {hits.length === 0
                ? `No alerts mention “${q}”`
                : `${hits.length.toLocaleString('en-US')} ${hits.length === 1 ? 'alert mentions' : 'alerts mention'} “${q}”`}
              {hits.length > shown.length && <span className="font-normal text-ink-muted">, showing the first {shown.length}</span>}
            </h2>
            {hits.length >= 5 && (
              <div className="mt-4">
                <MonthCounts months={months} counts={byMonth} label={`Matching alerts by month posted. Alerts posted before ${formatInstantDay('2026-01-02T17:00:00Z')} are not counted.`} />
              </div>
            )}
            <ol className="mt-4">
              {shown.map((hit) => (
                <Result key={hit.parkCode + hit.alert.npsAlertId} hit={hit} q={q} />
              ))}
            </ol>
          </section>
        )}
      </main>
    </>
  )
}

function Result({ hit, q }: { hit: SearchHit; q: string }) {
  const { alert } = hit
  const source =
    alert.versions.find((v) => snippet(`${v.title} ${v.description}`, q)) ?? alert.current
  const parts = snippet(source.description, q) ?? snippet(source.title, q)
  return (
    <li className="border-b border-rule py-4">
      <p className="mb-1 flex flex-wrap items-center gap-x-2 text-sm text-ink-muted">
        <CategoryBadge category={alert.current.category} />
        <span aria-hidden="true">·</span>
        <Link href={parkPath(hit.parkCode)} className="text-ink-muted">
          {hit.parkName}
        </Link>
        <span aria-hidden="true">·</span>
        <span>{alert.isActive ? 'Posted now' : 'No longer posted'}</span>
      </p>
      <Link href={alertPath(hit.parkCode, alert.npsAlertId)} className="font-semibold no-underline hover:underline">
        {alert.current.title}
      </Link>
      {parts && (
        <p className="mt-1 max-w-3xl font-serif text-ink">
          {parts.map((p, i) => (p.match ? <mark key={i} className="bg-[var(--mark)] text-ink">{p.text}</mark> : <span key={i}>{p.text}</span>))}
        </p>
      )}
      <p className="mt-1 text-sm text-ink-muted tabular">
        First seen {formatInstantDay(alert.firstSeenAt)}
        {alert.versions.length > 1 && ` · phrase in ${hit.matching} of ${alert.versions.length} versions`}
      </p>
    </li>
  )
}
