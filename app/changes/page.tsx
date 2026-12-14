import type { Metadata } from 'next'
import Link from 'next/link'
import { redirect } from 'next/navigation'
import TitleBand from '@/app/components/TitleBand'
import ChangeList from '@/app/components/ChangeList'
import Collapsible from '@/app/components/Collapsible'
import { getChanges, getSiteIndex, type ParkSummary } from '@/lib/queries'
import { CATEGORY_NAMES, filtersToQuery, parseChangeFilters, type ChangeFilters } from '@/lib/filters'
import { parkCodeSchema } from '@/lib/validation'
import { formatDayKey } from '@/lib/time'

// Rendered per request; data comes from the five-minute cache in lib/queries.ts.
export const dynamic = 'force-dynamic'

const PAGE_SIZE = 100

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> }

export async function generateMetadata({ searchParams }: Props): Promise<Metadata> {
  const filters = parseChangeFilters(await searchParams)
  const filtered = Object.keys(filters).length > 0
  const title = 'Changes to National Park alerts'
  const description = 'Every National Park Service alert posted or edited, across every park, with the words that changed.'
  return {
    title,
    description,
    alternates: {
      canonical: '/changes',
      types: { 'application/rss+xml': `/feeds/changes.xml${filtersToQuery({ ...filters, before: undefined })}` },
    },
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

  const { changes, nextBefore } = await getChanges(filters, PAGE_SIZE)
  const types = [...new Set(parks.map((p) => p.group))].sort()
  const parkName = filters.park ? parks.find((p) => p.code === filters.park)?.name : undefined
  const feedQuery = filtersToQuery({ ...filters, before: undefined })

  return (
    <>
      <TitleBand title={parkName ? `Changes at ${parkName}` : 'Changes'} size="sm" />

      <main id="main" className="mx-auto max-w-5xl px-5 py-6 sm:px-8">
        <Collapsible label={`Filters${activeCount(filters) ? ` (${activeCount(filters)})` : ''}`}>
          <FilterForm filters={filters} types={types} parks={parks} parkName={parkName} />
        </Collapsible>
        <ActiveFilters filters={filters} parkName={parkName} />

        <div className="mb-6 mt-3 flex flex-wrap items-center justify-between gap-x-4 gap-y-2 text-sm">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="mr-1 text-xs font-medium uppercase tracking-[0.06em] text-ink-muted">Quick views:</span>
            <QuickPreset href="/changes?category=closure" active={filters.category === 'closure' && !filters.kind} label="Closures" />
            <QuickPreset href="/changes?category=danger" active={filters.category === 'danger' && !filters.kind} label="Danger" />
            <QuickPreset href="/changes?kind=edited" active={filters.kind === 'edited' && !filters.category} label="Edits only" />
            <QuickPreset href="/changes?kind=posted" active={filters.kind === 'posted' && !filters.category} label="New alerts" />
          </div>
          <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-ink-muted">
            <span>Subscribe:</span>
            <a href={`/feeds/changes.xml${feedQuery}`} className="no-underline hover:underline">
              RSS
            </a>
            <a href={`/feeds/changes.json${feedQuery}`} className="no-underline hover:underline">
              JSON Feed
            </a>
            <a href={`/api/v1/changes${feedQuery}`} className="no-underline hover:underline">
              API
            </a>
          </p>
        </div>

        {changes.length === 0 ? (
          <p className="border border-rule bg-surface px-5 py-8 text-center text-ink-muted">No changes match these filters.</p>
        ) : (
          <ChangeList changes={changes} showPark={!filters.park} />
        )}

        {nextBefore && (
          <p className="mt-6 text-right">
            <Link href={`/changes${filtersToQuery({ ...filters, before: nextBefore })}`} rel="nofollow" className="btn-secondary">
              Older changes →
            </Link>
          </p>
        )}
      </main>
    </>
  )
}

function QuickPreset({ href, active, label }: { href: string; active: boolean; label: string }) {
  return (
    <Link
      href={href}
      className={`inline-flex items-center border px-2.5 py-1 text-xs font-medium no-underline transition-colors ${
        active
          ? 'border-band bg-band text-band-ink'
          : 'border-rule bg-surface text-ink-muted hover:border-rule-strong hover:text-ink'
      }`}
    >
      {label}
    </Link>
  )
}

function activeCount(f: ChangeFilters) {
  return Object.keys({ ...f, before: undefined }).filter((k) => f[k as keyof ChangeFilters]).length
}

function ActiveFilters({ filters, parkName }: { filters: ChangeFilters; parkName?: string }) {
  const chips: { label: string; without: ChangeFilters }[] = []
  const base = { ...filters, before: undefined }
  if (filters.q) chips.push({ label: `“${filters.q}”`, without: { ...base, q: undefined } })
  if (filters.category) chips.push({ label: CATEGORY_NAMES[filters.category], without: { ...base, category: undefined } })
  if (filters.kind) chips.push({ label: filters.kind === 'posted' ? 'New alerts' : 'Edits', without: { ...base, kind: undefined } })
  if (filters.type) chips.push({ label: filters.type, without: { ...base, type: undefined } })
  if (filters.park) chips.push({ label: parkName ?? filters.park, without: { ...base, park: undefined } })
  if (filters.from) chips.push({ label: `From ${formatDayKey(filters.from)}`, without: { ...base, from: undefined } })
  if (filters.to) chips.push({ label: `To ${formatDayKey(filters.to)}`, without: { ...base, to: undefined } })
  if (chips.length === 0) return null
  return (
    <ul aria-label="Active filters" className="mt-3 flex flex-wrap items-center gap-2 text-sm">
      {chips.map((c) => (
        <li key={c.label}>
          <Link
            href={`/changes${filtersToQuery(c.without)}`}
            className="inline-flex min-h-8 items-center gap-1.5 border border-rule-strong bg-surface px-2.5 py-1 text-xs font-medium no-underline hover:bg-paper-raised"
            aria-label={`Remove filter: ${c.label}`}
          >
            {c.label} <span aria-hidden="true">×</span>
          </Link>
        </li>
      ))}
      <li>
        <Link href="/changes" className="text-xs text-ink-muted hover:text-ink">
          Clear all
        </Link>
      </li>
    </ul>
  )
}

function FilterForm({ filters, types, parks, parkName }: { filters: ChangeFilters; types: string[]; parks: ParkSummary[]; parkName?: string }) {
  const labelCls = 'block text-xs font-semibold uppercase tracking-[0.06em] text-ink-muted'
  return (
    <form method="get" action="/changes" className="border border-rule bg-surface p-4">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-[1.2fr_1fr_0.9fr_1fr]">
        <label className={labelCls}>
          Keyword
          <input
            type="search"
            name="q"
            defaultValue={filters.q ?? ''}
            placeholder="Road, bear, fire…"
            className="field-control mt-1 font-normal normal-case tracking-normal"
          />
        </label>
        <label className={labelCls}>
          Park
          <input
            name="park"
            list="park-names"
            defaultValue={parkName ?? ''}
            placeholder="Any park"
            className="field-control mt-1 font-normal normal-case tracking-normal"
          />
          <datalist id="park-names">
            {parks.map((p) => (
              <option key={p.code} value={p.name} />
            ))}
          </datalist>
        </label>
        <label className={labelCls}>
          Category
          <select name="category" defaultValue={filters.category ?? ''} className="field-control field-select mt-1 font-normal normal-case tracking-normal">
            <option value="">All categories</option>
            {Object.entries(CATEGORY_NAMES).map(([key, name]) => (
              <option key={key} value={key}>
                {name}
              </option>
            ))}
          </select>
        </label>
        <label className={labelCls}>
          Change type
          <select name="kind" defaultValue={filters.kind ?? ''} className="field-control field-select mt-1 font-normal normal-case tracking-normal">
            <option value="">New or edited</option>
            <option value="posted">New alerts</option>
            <option value="edited">Edits</option>
          </select>
        </label>
      </div>
      <div className="mt-3 grid gap-3 sm:grid-cols-3 lg:grid-cols-[1.2fr_1fr_1fr_auto] lg:items-end">
        <label className={labelCls}>
          Park type
          <select name="type" defaultValue={filters.type ?? ''} className="field-control field-select mt-1 font-normal normal-case tracking-normal">
            <option value="">All types</option>
            {types.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>
        </label>
        <label className={labelCls}>
          From
          <input type="date" name="from" defaultValue={filters.from ?? ''} className="field-control mt-1 font-normal normal-case tracking-normal" />
        </label>
        <label className={labelCls}>
          To
          <input type="date" name="to" defaultValue={filters.to ?? ''} className="field-control mt-1 font-normal normal-case tracking-normal" />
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
