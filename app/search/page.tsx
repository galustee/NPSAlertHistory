import type { Metadata } from 'next'
import Link from 'next/link'
import AlertRow from '@/app/components/AlertRow'
import CategoryLinks from '@/app/components/CategoryLinks'
import TitleBand from '@/app/components/TitleBand'
import { categoryKey, type CategoryKey } from '@/lib/categories'
import { searchAlerts, type SearchHit } from '@/lib/queries'
import { alertPath, parkPath } from '@/lib/paths'
import { snippet } from '@/lib/snippet'
import { dayKey, formatShortDay } from '@/lib/time'
import MonthCounts from '@/app/components/MonthCounts'
import { firstNpsDay, monthsBetween, postedDay, RECORD_START_DAY } from '@/lib/timeline'

// Rendered per request; data comes from the shared copy in lib/archive.ts.
export const dynamic = 'force-dynamic'

type StatusFilter = 'all' | 'active' | 'past'
type CatFilter = 'all' | 'closure' | 'danger' | 'caution' | 'info'

type RawParam = string | string[] | undefined
type Props = {
  searchParams: Promise<{
    q?: RawParam
    status?: RawParam
    category?: RawParam
    month?: RawParam
  }>
}

function first(raw: RawParam): string {
  return (Array.isArray(raw) ? raw[0] : raw) ?? ''
}

function readQuery(raw: RawParam): string {
  return first(raw).replace(/\s+/g, ' ').trim().slice(0, 100)
}

function readStatus(raw: RawParam): StatusFilter {
  const v = first(raw).toLowerCase()
  return v === 'active' || v === 'past' ? v : 'all'
}

function readCategory(raw: RawParam): CatFilter {
  const v = first(raw).toLowerCase()
  return v === 'closure' || v === 'danger' || v === 'caution' || v === 'info' ? v : 'all'
}

function readMonth(raw: RawParam): string | null {
  const v = first(raw).trim()
  return /^\d{4}-\d{2}$/.test(v) ? v : null
}

function monthLabel(ym: string): string {
  return new Date(ym + '-15T12:00:00Z').toLocaleDateString('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' })
}

function buildSearchHref(params: {
  q: string
  status: StatusFilter
  category: CatFilter
  month: string | null
}): string {
  const sp = new URLSearchParams()
  if (params.q) sp.set('q', params.q)
  if (params.status !== 'all') sp.set('status', params.status)
  if (params.category !== 'all') sp.set('category', params.category)
  if (params.month) sp.set('month', params.month)
  const qs = sp.toString()
  return qs ? `/search?${qs}` : '/search'
}

export async function generateMetadata({ searchParams }: Props): Promise<Metadata> {
  const q = readQuery((await searchParams).q)
  return {
    title: q ? `“${q}” in park alerts` : 'Search park alerts',
    description: 'Search every National Park Service alert recorded in Landlog since January 2026.',
    alternates: { canonical: '/search' },
    robots: q ? { index: false, follow: true } : undefined,
  }
}

const EXAMPLES = ['rockfall', 'bear activity', 'staffing', 'government shutdown', 'road closed']

export default async function SearchPage({ searchParams }: Props) {
  const sp = await searchParams
  const q = readQuery(sp.q)
  const status = readStatus(sp.status)
  const category = readCategory(sp.category)
  const month = readMonth(sp.month)

  const hits = q.length >= 2 ? await searchAlerts(q) : null

  const catCounts: Record<CategoryKey, number> = { closure: 0, danger: 0, caution: 0, info: 0, other: 0 }
  for (const h of hits ?? []) catCounts[categoryKey(h.alert.current.category)]++

  // Filter by status & category first so MonthCounts always shows the full timeline for clicking between months
  const faceted = hits
    ? hits.filter((h) => {
        if (status === 'active' && !h.alert.isActive) return false
        if (status === 'past' && h.alert.isActive) return false
        if (category !== 'all' && categoryKey(h.alert.current.category) !== category) return false
        return true
      })
    : null

  const months = monthsBetween(RECORD_START_DAY.slice(0, 7), dayKey(new Date()).slice(0, 7))
  const byMonth = months.map(() => 0)
  for (const h of faceted ?? []) {
    const ym = postedDay(h.alert.firstSeenAt, firstNpsDay(h.alert)).slice(0, 7)
    const i = months.indexOf(ym)
    if (i >= 0) byMonth[i]++
  }

  const ordered = faceted
    ? month
      ? faceted.filter((h) => postedDay(h.alert.firstSeenAt, firstNpsDay(h.alert)).slice(0, 7) === month)
      : faceted
    : null

  const shown = ordered?.slice(0, 100) ?? []
  const hasFacet = status !== 'all' || category !== 'all' || month !== null

  return (
    <>
      <TitleBand title="Search" />

      <main id="main" className="mx-auto max-w-7xl px-5 py-6 sm:px-8">
        <form action="/search" role="search" className="flex max-w-3xl flex-col gap-2 sm:flex-row">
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
            placeholder="Any word or phrase in an alert"
            className="field-control flex-1 !border-rule-strong !text-base"
          />
          {status !== 'all' && <input type="hidden" name="status" value={status} />}
          {category !== 'all' && <input type="hidden" name="category" value={category} />}
          {month && <input type="hidden" name="month" value={month} />}
          <button type="submit" className="btn-primary shrink-0">
            Search
          </button>
        </form>

        {!hits && (
          <p className="mt-4 flex flex-wrap gap-x-5 gap-y-1">
            {EXAMPLES.map((ex) => (
              <Link key={ex} href={`/search?q=${encodeURIComponent(ex)}`} className="text-ink-muted hover:text-ink">
                {ex}
              </Link>
            ))}
          </p>
        )}

        {hits && ordered && (
          <section aria-labelledby="results-heading" className="mt-8">
            <h2 id="results-heading" className="text-lg font-semibold leading-tight" aria-live="polite">
              {hits.length === 0 ? `No alert mentions “${q}”` : `${number(hits.length)} ${hits.length === 1 ? 'alert mentions' : 'alerts mention'} “${q}”`}
            </h2>

            {hits.length > 0 && (
              <div className="mt-3 flex flex-wrap items-center justify-between gap-x-8 gap-y-2">
                <CategoryLinks
                  active={category === 'all' ? null : category}
                  counts={catCounts}
                  hrefFor={(c) => buildSearchHref({ q, status, category: c ?? 'all', month })}
                />
                <nav aria-label="Status" className="flex gap-x-5">
                  {(
                    [
                      ['all', 'Any time'],
                      ['active', 'Posted now'],
                      ['past', 'Taken down'],
                    ] as const
                  ).map(([key, label]) => (
                    <Link
                      key={key}
                      href={buildSearchHref({ q, status: key, category, month })}
                      aria-current={status === key ? 'true' : undefined}
                      className={`border-b-2 py-1 no-underline ${
                        status === key ? 'border-band-accent font-semibold text-ink' : 'border-transparent text-ink-muted hover:text-ink'
                      }`}
                    >
                      {label}
                    </Link>
                  ))}
                </nav>
              </div>
            )}

            {(faceted?.length ?? 0) >= 5 && (
              <div className="mt-5">
                <MonthCounts
                  months={months}
                  counts={byMonth}
                  activeMonth={month}
                  hrefForMonth={(m) => buildSearchHref({ q, status, category, month: month === m ? null : m })}
                />
              </div>
            )}

            {(hasFacet || ordered.length > shown.length) && hits.length > 0 && (
              <p className="mt-5 text-ink-muted">
                {ordered.length > shown.length ? `Showing ${shown.length} of ${number(ordered.length)}` : `${number(ordered.length)} shown`}
                {month && `, posted in ${monthLabel(month)}`}.{' '}
                {hasFacet && <Link href={`/search?q=${encodeURIComponent(q)}`}>Show all {number(hits.length)}</Link>}
              </p>
            )}

            {shown.length > 0 && (
              <ol className="mt-5 divide-y divide-rule border-y border-b-rule border-t-rule-strong">
                {shown.map((hit) => (
                  <Result key={hit.parkCode + hit.alert.npsAlertId} hit={hit} q={q} />
                ))}
              </ol>
            )}
          </section>
        )}
      </main>
    </>
  )
}

function number(n: number) {
  return n.toLocaleString('en-US')
}

function Result({ hit, q }: { hit: SearchHit; q: string }) {
  const { alert } = hit
  const source = alert.versions.find((v) => snippet(`${v.title} ${v.description}`, q)) ?? alert.current
  const parts = snippet(source.description, q)
  return (
    <AlertRow
      category={alert.current.category}
      href={alertPath(hit.parkCode, alert.npsAlertId, alert.current.title)}
      title={alert.current.title}
      place={
        <Link href={parkPath(hit.parkCode)} className="no-underline hover:underline">
          {hit.parkName}
        </Link>
      }
      note={`${formatShortDay(postedDay(alert.firstSeenAt, firstNpsDay(alert)) + 'T17:00:00Z')}${alert.isActive ? ', posted now' : ''}`}
    >
      {!parts && source.description && <p className="mt-1 line-clamp-2 font-serif leading-relaxed">{source.description}</p>}
      {parts && (
        <p className="mt-1 font-serif leading-relaxed">
          {parts.map((p, i) => (p.match ? <mark key={i} className="bg-[var(--mark)] px-0.5 text-ink">{p.text}</mark> : <span key={i}>{p.text}</span>))}
        </p>
      )}
    </AlertRow>
  )
}
