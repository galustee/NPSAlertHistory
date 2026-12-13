import type { Metadata } from 'next'
import Link from 'next/link'
import TitleBand from '@/app/components/TitleBand'
import CategoryBadge from '@/app/components/CategoryBadge'
import { searchAlerts, type SearchHit } from '@/lib/queries'
import { alertPath, parkPath } from '@/lib/paths'
import { snippet } from '@/lib/snippet'
import { formatInstantDay } from '@/lib/time'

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

  return (
    <>
      <TitleBand title="Search">
        <p>Every wording of every alert Landlog has recorded, including ones NPS has since edited or taken down.</p>
      </TitleBand>

      <main id="main" className="mx-auto max-w-5xl px-5 py-10 sm:px-8">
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
            placeholder="A word or phrase, e.g. rockfall"
            className="block w-full rounded-none border border-rule-strong bg-paper-raised px-3 py-2 text-base text-ink placeholder:text-ink-muted"
          />
          <button type="submit" className="bg-band px-4 py-2 font-semibold text-band-ink">
            Search
          </button>
        </form>
        <p className="mt-2 text-sm text-ink-muted">
          Matches the exact phrase, ignoring case. Try{' '}
          {EXAMPLES.map((ex, i) => (
            <span key={ex}>
              <Link href={`/search?q=${encodeURIComponent(ex)}`}>{ex}</Link>
              {i < EXAMPLES.length - 1 ? ', ' : '.'}
            </span>
          ))}
        </p>

        {hits && (
          <section aria-labelledby="results-heading" className="mt-10">
            <h2 id="results-heading" className="border-b-2 border-rule-strong pb-2 text-lg font-bold tabular" aria-live="polite">
              {hits.length === 0
                ? `No alerts mention “${q}”`
                : `${hits.length.toLocaleString('en-US')} ${hits.length === 1 ? 'alert mentions' : 'alerts mention'} “${q}”`}
              {hits.length > shown.length && <span className="font-normal text-ink-muted">, showing the first {shown.length}</span>}
            </h2>
            <ol>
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
      <div className="mb-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-ink-muted">
        <CategoryBadge category={alert.current.category} />
        <span className="text-xs font-semibold uppercase tracking-wide">{alert.isActive ? 'Posted now' : 'No longer posted'}</span>
        <Link href={parkPath(hit.parkCode)} className="text-ink-muted">
          {hit.parkName}
        </Link>
      </div>
      <Link href={alertPath(hit.parkCode, alert.npsAlertId)} className="font-semibold no-underline hover:underline">
        {alert.current.title}
      </Link>
      {parts && (
        <p className="mt-1 max-w-3xl font-serif text-ink-muted">
          {parts.map((p, i) => (p.match ? <mark key={i} className="bg-[var(--cat-caution-bg)] text-ink">{p.text}</mark> : <span key={i}>{p.text}</span>))}
        </p>
      )}
      <p className="mt-1 text-xs text-ink-muted tabular">
        {hit.matching > 0 && `${hit.matching} of ${alert.versions.length} wordings mention it · `}
        first seen {formatInstantDay(alert.firstSeenAt)}
      </p>
    </li>
  )
}
