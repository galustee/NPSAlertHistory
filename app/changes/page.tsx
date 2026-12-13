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

        <p className="mb-6 mt-2 flex flex-wrap gap-x-4 gap-y-1 text-sm">
          <span className="text-ink-muted">Follow these changes:</span>
          <a href={`/feeds/changes.xml${feedQuery}`}>RSS</a>
          <a href={`/feeds/changes.json${feedQuery}`}>JSON Feed</a>
          <a href={`/api/v1/changes${feedQuery}`}>API</a>
        </p>

        {changes.length === 0 ? <p className="border-t border-rule-strong py-6 text-ink-muted">No changes.</p> : <ChangeList changes={changes} showPark={!filters.park} />}

        {nextBefore && (
          <p className="mt-6 text-right">
            <Link href={`/changes${filtersToQuery({ ...filters, before: nextBefore })}`} rel="nofollow">
              Older changes →
            </Link>
          </p>
        )}
      </main>
    </>
  )
}

function activeCount(f: ChangeFilters) {
  return Object.keys({ ...f, before: undefined }).filter((k) => f[k as keyof ChangeFilters]).length
}

function ActiveFilters({ filters, parkName }: { filters: ChangeFilters; parkName?: string }) {
  const chips: { label: string; without: ChangeFilters }[] = []
  const base = { ...filters, before: undefined }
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
          <Link href={`/changes${filtersToQuery(c.without)}`} className="inline-flex min-h-9 items-center gap-1.5 border border-rule-strong px-2 no-underline hover:bg-rule" aria-label={`Remove filter: ${c.label}`}>
            {c.label} <span aria-hidden="true">×</span>
          </Link>
        </li>
      ))}
      <li>
        <Link href="/changes">Clear all</Link>
      </li>
    </ul>
  )
}

function FilterForm({ filters, types, parks, parkName }: { filters: ChangeFilters; types: string[]; parks: ParkSummary[]; parkName?: string }) {
  const field = 'mt-1 block min-h-11 w-full rounded-none border border-rule-strong bg-paper-raised px-2 py-1.5 text-base text-ink sm:min-h-0'
  return (
    <form method="get" action="/changes" className="grid gap-3 border-y border-rule py-4 sm:grid-cols-3 lg:grid-cols-6">
      <label className="text-sm font-medium">
        Category
        <select name="category" defaultValue={filters.category ?? ''} className={field}>
          <option value="">All</option>
          {Object.entries(CATEGORY_NAMES).map(([key, name]) => (
            <option key={key} value={key}>
              {name}
            </option>
          ))}
        </select>
      </label>
      <label className="text-sm font-medium">
        Change
        <select name="kind" defaultValue={filters.kind ?? ''} className={field}>
          <option value="">New or edited</option>
          <option value="posted">New alerts</option>
          <option value="edited">Edits</option>
        </select>
      </label>
      <label className="text-sm font-medium">
        Park type
        <select name="type" defaultValue={filters.type ?? ''} className={field}>
          <option value="">All types</option>
          {types.map((t) => (
            <option key={t} value={t}>
              {t}
            </option>
          ))}
        </select>
      </label>
      <label className="text-sm font-medium">
        Park
        <input name="park" list="park-names" defaultValue={parkName ?? ''} placeholder="Any park" className={field} />
        <datalist id="park-names">
          {parks.map((p) => (
            <option key={p.code} value={p.name} />
          ))}
        </datalist>
      </label>
      <label className="text-sm font-medium">
        From
        <input type="date" name="from" defaultValue={filters.from ?? ''} className={field} />
      </label>
      <label className="text-sm font-medium">
        To
        <input type="date" name="to" defaultValue={filters.to ?? ''} className={field} />
      </label>
      <div className="sm:col-span-3 lg:col-span-6">
        <button type="submit" className="min-h-11 bg-band px-4 py-2 font-semibold text-band-ink sm:min-h-0">
          Apply filters
        </button>
      </div>
    </form>
  )
}
