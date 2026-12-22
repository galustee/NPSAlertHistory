import type { Metadata } from 'next'
import Link from 'next/link'
import { redirect } from 'next/navigation'
import TitleBand from '@/app/components/TitleBand'
import ChangeList from '@/app/components/ChangeList'
import CategoryLinks from '@/app/components/CategoryLinks'
import Collapsible from '@/app/components/Collapsible'
import ParkCombobox from '@/app/components/ParkCombobox'
import { getChanges, getSiteIndex, type ParkSummary } from '@/lib/queries'
import { filtersToQuery, parseChangeFilters, type ChangeFilters } from '@/lib/filters'
import { parkCodeSchema } from '@/lib/validation'
import { foldName } from '@/lib/park-names'

// Rendered per request; data comes from the shared copy in lib/archive.ts.
export const dynamic = 'force-dynamic'

const PAGE_SIZE = 100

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
    const match = parks.find((p) => foldName(p.name) === foldName(rawPark))
    redirect(`/changes${filtersToQuery({ ...filters, park: match?.code })}`)
  }

  // Default to newly posted alerts unless ?kind=edited is explicitly requested.
  const effectiveFilters: ChangeFilters = { ...filters, kind: filters.kind ?? 'posted' }
  const { changes, nextBefore } = await getChanges(effectiveFilters, PAGE_SIZE)
  const types = [...new Set(parks.map((p) => p.group))].sort()
  const parkName = filters.park ? parks.find((p) => p.code === filters.park)?.name : undefined

  const count = activeCount(filters)

  return (
    <>
      <TitleBand title={parkName ? `Alerts from ${parkName}` : 'Alerts'} />

      <main id="main" className="mx-auto max-w-7xl px-5 py-6 sm:px-8">
        <Collapsible label={`Filters${count ? ` (${count})` : ''}`}>
          <FilterForm filters={filters} types={types} parks={parks} parkName={parkName} />
        </Collapsible>
        <div className="mb-5 mt-4 flex flex-wrap items-center justify-between gap-x-6 gap-y-2">
          <CategoryLinks
            active={filters.category ?? null}
            hrefFor={(c) => `/changes${filtersToQuery({ ...filters, before: undefined, category: c ?? undefined })}`}
          />
          {count > 0 && (
            <Link href="/changes" className="text-sm">
              Clear filters
            </Link>
          )}
        </div>

        {changes.length === 0 ? (
          <p className="py-10 text-ink-muted">No alerts match.</p>
        ) : (
          <ChangeList changes={changes} showPark={!filters.park} />
        )}

        {nextBefore && (
          <p className="mt-6 text-right">
            <Link href={`/changes${filtersToQuery({ ...filters, before: nextBefore })}`} rel="nofollow" className="btn-secondary">
              Older alerts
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

function FilterForm({ filters, types, parks, parkName }: { filters: ChangeFilters; types: string[]; parks: ParkSummary[]; parkName?: string }) {
  const label = 'block text-sm text-ink-muted'
  return (
    <form
      method="get"
      action="/changes"
      className="grid gap-3 sm:grid-cols-2 lg:grid-cols-[1.2fr_1.6fr_1.2fr_auto_auto_auto] lg:items-end"
    >
      {filters.category && <input type="hidden" name="category" value={filters.category} />}
      <label className={label}>
        Containing
        <input type="search" name="q" defaultValue={filters.q ?? ''} className="field-control mt-1" />
      </label>
      <div className={label}>
        <label htmlFor="changes-park">Park</label>
        <div className="mt-1">
          <ParkCombobox
            id="changes-park"
            name="park"
            parks={parks.map((p) => ({ code: p.code, name: p.name }))}
            defaultValue={parkName ?? ''}
            placeholder="Any"
            inputClassName="field-control"
          />
        </div>
      </div>
      <label className={label}>
        Type of park
        <select name="type" defaultValue={filters.type ?? ''} className="field-control field-select mt-1">
          <option value="">Any</option>
          {types.map((t) => (
            <option key={t} value={t}>
              {t}
            </option>
          ))}
        </select>
      </label>
      <label className={label}>
        From
        <input type="date" name="from" defaultValue={filters.from ?? ''} className="field-control mt-1" />
      </label>
      <label className={label}>
        To
        <input type="date" name="to" defaultValue={filters.to ?? ''} className="field-control mt-1" />
      </label>
      <button type="submit" className="btn-primary">
        Filter
      </button>
    </form>
  )
}
