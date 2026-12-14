import type { Metadata } from 'next'
import Link from 'next/link'
import TitleBand from '@/app/components/TitleBand'
import CategoryBadge from '@/app/components/CategoryBadge'
import { categoryKey, type CategoryKey } from '@/lib/categories'
import { searchAlerts, type SearchHit } from '@/lib/queries'
import { alertPath, parkPath } from '@/lib/paths'
import { snippet } from '@/lib/snippet'
import { dayKey, formatInstantDay } from '@/lib/time'
import MonthCounts from '@/app/components/MonthCounts'
import { firstNpsDay, monthsBetween, postedDay, RECORD_START_DAY } from '@/lib/timeline'

// Rendered per request; data comes from the five-minute cache in lib/queries.ts.
export const dynamic = 'force-dynamic'

type StatusFilter = 'all' | 'active' | 'past'
type CatFilter = 'all' | 'closure' | 'danger' | 'caution' | 'info'
type SortMode = 'recent' | 'versions'

type RawParam = string | string[] | undefined
type Props = {
  searchParams: Promise<{
    q?: RawParam
    status?: RawParam
    category?: RawParam
    sort?: RawParam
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

function readSort(raw: RawParam): SortMode {
  return first(raw).toLowerCase() === 'versions' ? 'versions' : 'recent'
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
  sort: SortMode
  month: string | null
}): string {
  const sp = new URLSearchParams()
  if (params.q) sp.set('q', params.q)
  if (params.status !== 'all') sp.set('status', params.status)
  if (params.category !== 'all') sp.set('category', params.category)
  if (params.sort !== 'recent') sp.set('sort', params.sort)
  if (params.month) sp.set('month', params.month)
  const qs = sp.toString()
  return qs ? `/search?${qs}` : '/search'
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

const CAT_LABELS: { key: Exclude<CatFilter, 'all'>; label: string }[] = [
  { key: 'closure', label: 'Park Closure' },
  { key: 'danger', label: 'Danger' },
  { key: 'caution', label: 'Caution' },
  { key: 'info', label: 'Information' },
]

export default async function SearchPage({ searchParams }: Props) {
  const sp = await searchParams
  const q = readQuery(sp.q)
  const status = readStatus(sp.status)
  const category = readCategory(sp.category)
  const sort = readSort(sp.sort)
  const month = readMonth(sp.month)

  const hits = q.length >= 2 ? await searchAlerts(q) : null

  const activeCount = hits ? hits.filter((h) => h.alert.isActive).length : 0
  const pastCount = hits ? hits.length - activeCount : 0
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

  const filtered = faceted
    ? month
      ? faceted.filter((h) => postedDay(h.alert.firstSeenAt, firstNpsDay(h.alert)).slice(0, 7) === month)
      : faceted
    : null

  const ordered = filtered
    ? sort === 'versions'
      ? [...filtered].sort(
          (a, b) =>
            b.alert.versions.length - a.alert.versions.length ||
            b.alert.current.seenAt.localeCompare(a.alert.current.seenAt)
        )
      : filtered
    : null

  const shown = ordered?.slice(0, 200) ?? []

  const hasFacet = status !== 'all' || category !== 'all' || sort !== 'recent' || month !== null
  const pill = (active: boolean) =>
    active
      ? 'inline-flex items-center border border-band bg-band px-2.5 py-1 text-xs font-semibold text-band-ink no-underline'
      : 'btn-secondary !min-h-0 px-2.5 py-1 text-xs'

  return (
    <>
      <TitleBand title="Search" size="sm">
        <p>Exact phrase across every recorded version, including removed alerts.</p>
      </TitleBand>

      <main id="main" className="mx-auto max-w-5xl px-5 py-6 sm:px-8 *:max-w-4xl">
        <div className="border border-rule bg-surface p-4 sm:p-5">
          <form action="/search" role="search" className="flex flex-col gap-2 sm:flex-row">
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
              placeholder="Word or phrase (e.g. rockfall, bear activity, road closed)"
              className="field-control flex-1"
            />
            {status !== 'all' && <input type="hidden" name="status" value={status} />}
            {category !== 'all' && <input type="hidden" name="category" value={category} />}
            {sort !== 'recent' && <input type="hidden" name="sort" value={sort} />}
            {month && <input type="hidden" name="month" value={month} />}
            <button type="submit" className="btn-primary shrink-0">
              Search
            </button>
          </form>
          <p className="mt-3 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-ink-muted">
            <span className="font-semibold uppercase tracking-wide">Try</span>
            {EXAMPLES.map((ex) => (
              <Link
                key={ex}
                href={`/search?q=${encodeURIComponent(ex)}`}
                className="border border-rule bg-paper px-2 py-0.5 text-ink no-underline transition-colors hover:border-rule-strong hover:bg-paper-raised"
              >
                {ex}
              </Link>
            ))}
          </p>
        </div>

        {hits && ordered && (
          <section aria-labelledby="results-heading" className="mt-8">
            <div className="flex flex-wrap items-baseline justify-between gap-2 border-b-2 border-rule-strong pb-2">
              <h2 id="results-heading" className="text-lg font-bold tabular" aria-live="polite">
                {ordered.length === 0
                  ? hasFacet && hits.length > 0
                    ? `No matching alerts under these filters (${hits.length.toLocaleString('en-US')} total for “${q}”)`
                    : `No alerts mention “${q}”`
                  : `${ordered.length.toLocaleString('en-US')} ${ordered.length === 1 ? 'alert mentions' : 'alerts mention'} “${q}”${month ? ` in ${monthLabel(month)}` : ''}`}
                {ordered.length > shown.length && <span className="font-normal text-ink-muted">, showing the first {shown.length}</span>}
              </h2>
              {hasFacet && (
                <Link href={`/search?q=${encodeURIComponent(q)}`} className="text-xs text-ink-muted hover:text-ink">
                  Clear filters
                </Link>
              )}
            </div>

            {hits.length > 0 && (
              <div className="mt-4 space-y-2.5 border border-rule bg-surface p-3.5 text-xs">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="mr-1 font-semibold uppercase tracking-wide text-ink-muted">Status</span>
                  <Link href={buildSearchHref({ q, status: 'all', category, sort, month })} className={pill(status === 'all')}>
                    All ({hits.length})
                  </Link>
                  <Link href={buildSearchHref({ q, status: 'active', category, sort, month })} className={pill(status === 'active')}>
                    Posted now ({activeCount})
                  </Link>
                  <Link href={buildSearchHref({ q, status: 'past', category, sort, month })} className={pill(status === 'past')}>
                    No longer posted ({pastCount})
                  </Link>
                  {month && (
                    <Link
                      href={buildSearchHref({ q, status, category, sort, month: null })}
                      className="ml-auto inline-flex items-center gap-1 border border-band-accent bg-band-accent/15 px-2.5 py-1 text-xs font-semibold text-ink no-underline hover:bg-band-accent/25"
                    >
                      <span>{monthLabel(month)}</span>
                      <span aria-hidden="true">×</span>
                    </Link>
                  )}
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-rule/70 pt-2.5">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="mr-1 font-semibold uppercase tracking-wide text-ink-muted">Type</span>
                    <Link href={buildSearchHref({ q, status, category: 'all', sort, month })} className={pill(category === 'all')}>
                      All
                    </Link>
                    {CAT_LABELS.map(({ key, label }) =>
                      catCounts[key] > 0 || category === key ? (
                        <Link
                          key={key}
                          href={buildSearchHref({ q, status, category: key, sort, month })}
                          className={pill(category === key)}
                        >
                          {label} ({catCounts[key]})
                        </Link>
                      ) : null
                    )}
                  </div>

                  <div className="flex items-center gap-1.5">
                    <span className="mr-1 font-semibold uppercase tracking-wide text-ink-muted">Sort</span>
                    <Link href={buildSearchHref({ q, status, category, sort: 'recent', month })} className={pill(sort === 'recent')}>
                      Most recent
                    </Link>
                    <Link href={buildSearchHref({ q, status, category, sort: 'versions', month })} className={pill(sort === 'versions')}>
                      Most edited
                    </Link>
                  </div>
                </div>
              </div>
            )}

            {(faceted?.length ?? 0) >= 5 && (
              <div className="mt-5 border border-rule bg-surface p-4">
                <MonthCounts
                  months={months}
                  counts={byMonth}
                  activeMonth={month}
                  hrefForMonth={(m) => buildSearchHref({ q, status, category, sort, month: month === m ? null : m })}
                  label={`Matching alerts by month posted. Click any bar to filter by month. Alerts posted before ${formatInstantDay('2026-01-02T17:00:00Z')} are not counted.`}
                />
              </div>
            )}

            {shown.length > 0 && (
              <ol className="mt-5 divide-y divide-rule border border-rule bg-surface">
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

function Result({ hit, q }: { hit: SearchHit; q: string }) {
  const { alert } = hit
  const source =
    alert.versions.find((v) => snippet(`${v.title} ${v.description}`, q)) ?? alert.current
  const parts = snippet(source.description, q) ?? snippet(source.title, q)
  return (
    <li className="px-5 py-4 transition-colors hover:bg-paper-raised/40">
      <p className="mb-1 flex flex-wrap items-center gap-x-2 text-xs text-ink-muted">
        <CategoryBadge category={alert.current.category} />
        <Link href={parkPath(hit.parkCode)} className="font-medium text-ink-muted no-underline hover:text-ink hover:underline">
          {hit.parkName}
        </Link>
        <span aria-hidden="true">·</span>
        <span>{alert.isActive ? 'Posted now' : 'No longer posted'}</span>
      </p>
      <Link href={alertPath(hit.parkCode, alert.npsAlertId)} className="font-display text-lg font-bold leading-snug no-underline hover:underline">
        {alert.current.title}
      </Link>
      {parts && (
        <p className="mt-1.5 max-w-3xl font-serif text-[0.975rem] leading-relaxed text-ink">
          {parts.map((p, i) => (p.match ? <mark key={i} className="bg-[var(--mark)] px-0.5 text-ink">{p.text}</mark> : <span key={i}>{p.text}</span>))}
        </p>
      )}
      <p className="mt-1.5 text-xs text-ink-muted tabular">
        First seen {formatInstantDay(alert.firstSeenAt)}
        {alert.versions.length > 1 && ` · phrase in ${hit.matching} of ${alert.versions.length} versions`}
      </p>
    </li>
  )
}
