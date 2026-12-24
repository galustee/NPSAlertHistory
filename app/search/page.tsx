import type { Metadata } from 'next'
import Link from '@/app/components/Link'
import TitleBand from '@/app/components/TitleBand'
import { categoryKey, categoryStyle, type CategoryKey } from '@/lib/categories'
import { searchAlerts, type SearchHit } from '@/lib/queries'
import { alertPath, parkPath } from '@/lib/paths'
import { snippet } from '@/lib/snippet'
import { dayKey, formatInstantDay } from '@/lib/time'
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

const CAT_LABELS: { key: Exclude<CatFilter, 'all'>; label: string }[] = [
  { key: 'closure', label: 'Closure' },
  { key: 'danger', label: 'Danger' },
  { key: 'caution', label: 'Caution' },
  { key: 'info', label: 'Info' },
]

const SHORT: Record<string, string> = {
  closure: 'Closure',
  danger: 'Danger',
  caution: 'Caution',
  info: 'Info',
  other: 'Other',
}

export default async function SearchPage({ searchParams }: Props) {
  const sp = await searchParams
  const q = readQuery(sp.q)
  const status = readStatus(sp.status)
  const category = readCategory(sp.category)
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

  const ordered = faceted
    ? month
      ? faceted.filter((h) => postedDay(h.alert.firstSeenAt, firstNpsDay(h.alert)).slice(0, 7) === month)
      : faceted
    : null

  const shown = ordered?.slice(0, 200) ?? []
  const hasFacet = status !== 'all' || category !== 'all' || month !== null

  const tabCls = (active: boolean) =>
    active
      ? 'font-semibold text-ink underline decoration-2 underline-offset-4 no-underline hover:underline'
      : 'text-ink-muted no-underline hover:text-ink hover:underline'

  return (
    <>
      <TitleBand title="Search" />

      <main id="main" className="mx-auto max-w-5xl px-5 py-6 sm:px-8">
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
            placeholder="Search active and past alerts (e.g. rockfall, bear activity)"
            className="field-control min-h-10 flex-1 border-rule-strong bg-surface text-sm sm:text-base"
          />
          {status !== 'all' && <input type="hidden" name="status" value={status} />}
          {category !== 'all' && <input type="hidden" name="category" value={category} />}
          {month && <input type="hidden" name="month" value={month} />}
          <button type="submit" className="btn-primary min-h-10 shrink-0 px-5">
            Search
          </button>
        </form>

        <p className="mt-2.5 flex flex-wrap items-baseline gap-x-3 gap-y-1 text-xs text-ink-muted">
          <span className="font-mono text-[0.68rem] uppercase tracking-wide">Try</span>
          {EXAMPLES.map((ex) => (
            <Link
              key={ex}
              href={`/search?q=${encodeURIComponent(ex)}`}
              className="text-ink-muted no-underline hover:text-ink hover:underline"
            >
              {ex}
            </Link>
          ))}
        </p>

        {hits && ordered && (
          <section aria-labelledby="results-heading" className="mt-8">
            <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-rule-strong pb-2">
              <h2 id="results-heading" className="text-base font-semibold tabular" aria-live="polite">
                {ordered.length === 0
                  ? hasFacet && hits.length > 0
                    ? `No matching alerts under these filters (${hits.length.toLocaleString('en-US')} total for “${q}”)`
                    : `No alerts mention “${q}”`
                  : `${ordered.length.toLocaleString('en-US')} ${ordered.length === 1 ? 'alert' : 'alerts'} for “${q}”${month ? ` · ${monthLabel(month)}` : ''}`}
                {ordered.length > shown.length && <span className="font-normal text-ink-muted"> (first {shown.length})</span>}
              </h2>
              {hasFacet && (
                <Link href={`/search?q=${encodeURIComponent(q)}`} className="font-mono text-xs text-ink-muted hover:text-ink">
                  Clear filters
                </Link>
              )}
            </div>

            {hits.length > 0 && (
              <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 border-b border-rule py-3 font-mono text-xs tabular">
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
                  <Link href={buildSearchHref({ q, status: 'all', category, month })} className={tabCls(status === 'all')}>
                    All <span className="text-ink-muted">{hits.length}</span>
                  </Link>
                  <Link href={buildSearchHref({ q, status: 'active', category, month })} className={tabCls(status === 'active')}>
                    Active <span className="text-ink-muted">{activeCount}</span>
                  </Link>
                  <Link href={buildSearchHref({ q, status: 'past', category, month })} className={tabCls(status === 'past')}>
                    Removed <span className="text-ink-muted">{pastCount}</span>
                  </Link>
                </div>

                <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
                  {CAT_LABELS.map(({ key, label }) =>
                    catCounts[key] > 0 || category === key ? (
                      <Link
                        key={key}
                        href={buildSearchHref({
                          q,
                          status,
                          category: category === key ? 'all' : key,
                          month,
                        })}
                        className={`inline-flex items-center gap-1.5 no-underline transition-opacity hover:text-ink ${
                          category === key
                            ? 'font-semibold text-ink underline decoration-2 underline-offset-4'
                            : category !== 'all'
                              ? 'text-ink-muted opacity-45 hover:opacity-100'
                              : 'text-ink'
                        }`}
                      >
                        <span
                          aria-hidden="true"
                          className="h-2 w-2 shrink-0 rounded-full"
                          style={{ background: `var(--cat-${key})` }}
                        />
                        <span>{label}</span>
                        <span className="text-ink-muted">{catCounts[key]}</span>
                      </Link>
                    ) : null
                  )}
                  {month && (
                    <Link
                      href={buildSearchHref({ q, status, category, month: null })}
                      className="inline-flex items-center gap-1 border border-band bg-band px-1.5 py-0.5 text-[0.7rem] font-medium text-band-ink no-underline"
                    >
                      <span>{monthLabel(month)}</span>
                      <span aria-hidden="true">×</span>
                    </Link>
                  )}
                </div>
              </div>
            )}

            {(faceted?.length ?? 0) >= 5 && (
              <div className="border-b border-rule py-5">
                <MonthCounts
                  months={months}
                  counts={byMonth}
                  activeMonth={month}
                  hrefForMonth={(m) => buildSearchHref({ q, status, category, month: month === m ? null : m })}
                  label="Posted by month"
                />
              </div>
            )}

            {shown.length > 0 && (
              <ol className="divide-y divide-rule border-b border-rule">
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
  const style = categoryStyle(alert.current.category)
  return (
    <li className="py-4 transition-colors">
      <p className="mb-1 flex flex-wrap items-center gap-x-2 font-mono text-xs text-ink-muted tabular">
        <span className="inline-flex items-center gap-1.5 text-ink">
          <span
            aria-hidden="true"
            className="h-2 w-2 shrink-0 rounded-full"
            style={{ background: `var(--cat-${style.key})` }}
          />
          {SHORT[style.key] ?? style.label}
        </span>
        <span aria-hidden="true">·</span>
        <Link href={parkPath(hit.parkCode)} className="font-sans font-medium text-ink-muted no-underline hover:text-ink hover:underline">
          {hit.parkName}
        </Link>
        <span aria-hidden="true">·</span>
        <span>{alert.isActive ? 'Active' : 'Removed'}</span>
        <span aria-hidden="true">·</span>
        <span>{formatInstantDay(alert.firstSeenAt)}</span>
      </p>
      <Link href={alertPath(hit.parkCode, alert.npsAlertId, alert.current.title)} className="text-base font-semibold leading-snug no-underline hover:underline">
        {alert.current.title}
      </Link>
      {parts && (
        <p className="mt-1.5 max-w-3xl font-serif text-[0.975rem] leading-relaxed text-ink">
          {parts.map((p, i) => (p.match ? <mark key={i} className="bg-[var(--mark)] px-0.5 text-ink">{p.text}</mark> : <span key={i}>{p.text}</span>))}
        </p>
      )}
    </li>
  )
}
