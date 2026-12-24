import type { Metadata } from 'next'
import Link from '@/app/components/Link'
import { redirect } from 'next/navigation'
import TitleBand from '@/app/components/TitleBand'
import ChangeList from '@/app/components/ChangeList'
import Collapsible from '@/app/components/Collapsible'
import ParkCombobox from '@/app/components/ParkCombobox'
import { getChanges, getSiteIndex, type ParkSummary } from '@/lib/queries'
import { CATEGORY_NAMES, filtersToQuery, parseChangeFilters, type ChangeFilters } from '@/lib/filters'
import { parkCodeSchema } from '@/lib/validation'
import { formatDayKey } from '@/lib/time'

// Rendered per request; data comes from the shared copy in lib/archive.ts.
export const dynamic = 'force-dynamic'

const PAGE_SIZE = 100

const CAT_SHORT = [
  { key: 'closure', label: 'Closure' },
  { key: 'danger', label: 'Danger' },
  { key: 'caution', label: 'Caution' },
  { key: 'info', label: 'Info' },
] as const

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> }

export async function generateMetadata({ searchParams }: Props): Promise<Metadata> {
  const filters = parseChangeFilters(await searchParams)
  const filtered = Object.keys(filters).length > 0
  const title = 'National Park alert log'
  const description = 'Chronological archive of National Park Service alerts posted across every park.'
  return {
    title,
    description,
    alternates: { canonical: '/changes' },
    openGraph: { title, description, url: '/changes', type: 'website' },
    // Filtered and paged views are for people, not for the index.
    robots: filtered ? { index: false, follow: true } : undefined,
  }
}

export default async function ChangesPage({ searchParams }: Props) {
  const raw = await searchParams
  const filters = parseChangeFilters(raw)
  const index = await getSiteIndex()
  const { parks } = index

  // The park field takes a name; turn it into the park code URL.
  const rawPark = typeof raw.park === 'string' ? raw.park.trim() : ''
  if (rawPark && !parkCodeSchema.safeParse(rawPark.toLowerCase()).success) {
    const match = parks.find((p) => p.name.toLowerCase() === rawPark.toLowerCase())
    redirect(`/changes${filtersToQuery({ ...filters, park: match?.code })}`)
  }

  // Default to newly posted alerts unless ?kind=edited is explicitly requested.
  const effectiveFilters: ChangeFilters = { ...filters, kind: filters.kind ?? 'posted' }
  const { changes, nextBefore } = await getChanges(effectiveFilters, PAGE_SIZE)
  const types = [...new Set(parks.map((p) => p.group))].sort()
  const parkName = filters.park ? parks.find((p) => p.code === filters.park)?.name : undefined

  const baseWithoutCat = { ...filters, before: undefined, category: undefined }

  return (
    <>
      <TitleBand title={parkName ? `Alerts · ${parkName}` : 'Alerts'}>
        <p>National Park Service alerts posted across {parkName ?? 'all parks'}.</p>
      </TitleBand>

      <main id="main" className="mx-auto max-w-5xl px-5 py-6 sm:px-8">
        <Collapsible label={`Filters${activeCount(filters) ? ` (${activeCount(filters)})` : ''}`}>
          <FilterForm filters={filters} types={types} parks={parks} parkName={parkName} />
        </Collapsible>

        {/* Category quick filter bar matching homepage */}
        <div className="mb-6 mt-4 flex flex-wrap items-center justify-between gap-x-6 gap-y-2 border-b border-rule pb-3 font-mono text-xs">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5">
            <Link
              href={`/changes${filtersToQuery(baseWithoutCat)}`}
              className={`no-underline transition-colors ${
                !filters.category
                  ? 'font-semibold text-ink underline decoration-2 underline-offset-4'
                  : 'text-ink-muted hover:text-ink'
              }`}
            >
              All
            </Link>
            {CAT_SHORT.map(({ key, label }) => {
              const active = filters.category === key
              return (
                <Link
                  key={key}
                  href={`/changes${filtersToQuery({ ...baseWithoutCat, category: active ? undefined : key })}`}
                  className={`inline-flex items-center gap-1.5 no-underline transition-opacity hover:text-ink ${
                    active
                      ? 'font-semibold text-ink underline decoration-2 underline-offset-4'
                      : filters.category
                        ? 'text-ink-muted opacity-45 hover:opacity-100'
                        : 'text-ink'
                  }`}
                >
                  <span
                    aria-hidden="true"
                    className="h-2.5 w-2.5 shrink-0 rounded-full"
                    style={{ background: `var(--cat-${key})` }}
                  />
                  <span>{label}</span>
                </Link>
              )
            })}
          </div>
          <ActiveFilters filters={filters} parkName={parkName} />
        </div>

        {changes.length === 0 ? (
          <p className="py-10 text-center text-sm text-ink-muted">No alerts match these filters.</p>
        ) : (
          <ChangeList changes={changes} showPark={!filters.park} />
        )}

        {nextBefore && (
          <p className="mt-6 text-right">
            <Link href={`/changes${filtersToQuery({ ...filters, before: nextBefore })}`} rel="nofollow" className="btn-secondary">
              Older alerts →
            </Link>
          </p>
        )}
      </main>
    </>
  )
}

function activeCount(f: ChangeFilters) {
  return Object.keys({ ...f, before: undefined, kind: undefined }).filter((k) => f[k as keyof ChangeFilters]).length
}

function ActiveFilters({ filters, parkName }: { filters: ChangeFilters; parkName?: string }) {
  const chips: { label: string; without: ChangeFilters }[] = []
  const base = { ...filters, before: undefined }
  if (filters.q) chips.push({ label: `“${filters.q}”`, without: { ...base, q: undefined } })
  if (filters.type) chips.push({ label: filters.type, without: { ...base, type: undefined } })
  if (filters.park) chips.push({ label: parkName ?? filters.park, without: { ...base, park: undefined } })
  if (filters.from) chips.push({ label: `From ${formatDayKey(filters.from)}`, without: { ...base, from: undefined } })
  if (filters.to) chips.push({ label: `To ${formatDayKey(filters.to)}`, without: { ...base, to: undefined } })
  if (chips.length === 0) return null
  return (
    <ul aria-label="Active filters" className="flex flex-wrap items-center gap-2">
      {chips.map((c) => (
        <li key={c.label}>
          <Link
            href={`/changes${filtersToQuery(c.without)}`}
            className="inline-flex items-center gap-1 border border-rule-strong bg-surface px-2 py-0.5 text-[0.72rem] font-medium text-ink no-underline hover:bg-paper-raised"
            aria-label={`Remove filter: ${c.label}`}
          >
            {c.label} <span aria-hidden="true">×</span>
          </Link>
        </li>
      ))}
      <li>
        <Link href="/changes" className="text-[0.72rem] text-ink-muted hover:text-ink">
          Clear
        </Link>
      </li>
    </ul>
  )
}

function FilterForm({ filters, types, parks, parkName }: { filters: ChangeFilters; types: string[]; parks: ParkSummary[]; parkName?: string }) {
  const labelCls = 'block font-mono text-[0.7rem] font-medium uppercase tracking-wide text-ink-muted'
  return (
    <form method="get" action="/changes" className="border-b border-rule pb-4">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-[1.2fr_1.2fr_0.9fr_0.9fr]">
        <label className={labelCls}>
          Keyword
          <input
            type="search"
            name="q"
            defaultValue={filters.q ?? ''}
            placeholder="Road, bear, fire…"
            className="field-control mt-1 font-sans normal-case tracking-normal"
          />
        </label>
        <div className={labelCls}>
          <label htmlFor="changes-park">Park</label>
          <div className="mt-1">
            <ParkCombobox
              id="changes-park"
              name="park"
              parks={parks.map((p) => ({ code: p.code, name: p.name }))}
              defaultValue={parkName ?? ''}
              placeholder="Any park"
              inputClassName="field-control font-sans normal-case tracking-normal"
            />
          </div>
        </div>
        <label className={labelCls}>
          Category
          <select name="category" defaultValue={filters.category ?? ''} className="field-control field-select mt-1 font-sans normal-case tracking-normal">
            <option value="">All categories</option>
            {Object.entries(CATEGORY_NAMES).map(([key, name]) => (
              <option key={key} value={key}>
                {name === 'Park Closure' ? 'Closure' : name === 'Information' ? 'Info' : name}
              </option>
            ))}
          </select>
        </label>
        <label className={labelCls}>
          Park type
          <select name="type" defaultValue={filters.type ?? ''} className="field-control field-select mt-1 font-sans normal-case tracking-normal">
            <option value="">All types</option>
            {types.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>
        </label>
      </div>
      <div className="mt-3 grid gap-3 sm:grid-cols-3 lg:grid-cols-[1fr_1fr_auto] lg:items-end">
        <label className={labelCls}>
          From
          <input type="date" name="from" defaultValue={filters.from ?? ''} className="field-control mt-1 font-sans normal-case tracking-normal" />
        </label>
        <label className={labelCls}>
          To
          <input type="date" name="to" defaultValue={filters.to ?? ''} className="field-control mt-1 font-sans normal-case tracking-normal" />
        </label>
        <div className="flex items-center gap-2">
          <button type="submit" className="btn-primary w-full lg:w-auto">
            Apply
          </button>
          {activeCount(filters) > 0 && (
            <Link href="/changes" className="btn-secondary shrink-0">
              Reset
            </Link>
          )}
        </div>
      </div>
    </form>
  )
}
