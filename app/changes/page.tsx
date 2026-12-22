import type { Metadata } from 'next'
import Link from 'next/link'
import { redirect } from 'next/navigation'
import TitleBand from '@/app/components/TitleBand'
import ChangeList from '@/app/components/ChangeList'
import ParkCombobox from '@/app/components/ParkCombobox'
import { getChanges, getSiteIndex, type ParkSummary } from '@/lib/queries'
import { CATEGORY_NAMES, filtersToQuery, parseChangeFilters, type ChangeFilters } from '@/lib/filters'
import { categoryName } from '@/lib/categories'
import { parkCodeSchema } from '@/lib/validation'
import { formatDayKey } from '@/lib/time'

// Rendered per request; data comes from the five-minute cache in lib/queries.ts.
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
    const match = parks.find((p) => p.name.toLowerCase() === rawPark.toLowerCase())
    redirect(`/changes${filtersToQuery({ ...filters, park: match?.code })}`)
  }

  // Default to newly posted alerts unless ?kind=edited is explicitly requested.
  const effectiveFilters: ChangeFilters = { ...filters, kind: filters.kind ?? 'posted' }
  const { changes, nextBefore } = await getChanges(effectiveFilters, PAGE_SIZE)
  const types = [...new Set(parks.map((p) => p.group))].sort()
  const parkName = filters.park ? parks.find((p) => p.code === filters.park)?.name : undefined

  return (
    <>
      <TitleBand
        title="Alerts"
        lines={activeCount(filters) === 0 ? ['Every park,', 'newest first'] : [
          parkName ?? 'Every park',
          filters.category ? CATEGORY_LABELS[filters.category] : null,
          filters.q ? `“${filters.q}”` : null,
          filters.type ?? null,
          filters.from ? `From ${shortDay(filters.from)}` : null,
          filters.to ? `To ${shortDay(filters.to)}` : null,
          activeCount(filters) > 0 ? (
            <Link key="clear" href="/changes" className="text-white">
              Show everything
            </Link>
          ) : null,
        ].filter((l) => l !== null)}
      />

      <main id="main" className="mx-auto max-w-[100rem] px-5 pb-6 pt-6 sm:px-8">
        <FilterForm filters={filters} types={types} parks={parks} parkName={parkName} />

        {changes.length === 0 ? <p className="py-6">No alerts match.</p> : <ChangeList changes={changes} />}

        {nextBefore && (
          <p className="border-t border-black pt-4 text-xl font-bold">
            <Link href={`/changes${filtersToQuery({ ...filters, before: nextBefore })}`} rel="nofollow">
              Older alerts
            </Link>
          </p>
        )}
      </main>
    </>
  )
}

const CATEGORY_LABELS = Object.fromEntries(
  Object.entries(CATEGORY_NAMES).map(([key, name]) => [key, categoryName(name)])
) as Record<keyof typeof CATEGORY_NAMES, string>

const shortDay = (day: string) => formatDayKey(day).replace(/^\w+, /, '')

function activeCount(f: ChangeFilters) {
  return Object.keys({ ...f, before: undefined, kind: undefined }).filter((k) => f[k as keyof ChangeFilters]).length
}

function FilterForm({ filters, types, parks, parkName }: { filters: ChangeFilters; types: string[]; parks: ParkSummary[]; parkName?: string }) {
  const label = 'block text-sm font-bold'
  return (
    <form method="get" action="/changes" className="mb-10">
      <div className="grid gap-x-5 gap-y-3 sm:grid-cols-2 lg:grid-cols-[1fr_1fr_12rem_auto] lg:items-end">
        <label className={label}>
          Words
          <input type="search" name="q" defaultValue={filters.q ?? ''} className="field-control mt-1 font-normal" />
        </label>
        <div className={label}>
          <label htmlFor="changes-park">Park</label>
          <div className="mt-1 font-normal">
            <ParkCombobox
              id="changes-park"
              name="park"
              parks={parks.map((p) => ({ code: p.code, name: p.name }))}
              defaultValue={parkName ?? ''}
              placeholder=""
              inputClassName="field-control"
            />
          </div>
        </div>
        <label className={label}>
          Category
          <select name="category" defaultValue={filters.category ?? ''} className="field-control field-select mt-1 font-normal">
            <option value="">Any</option>
            {Object.entries(CATEGORY_LABELS).map(([key, name]) => (
              <option key={key} value={key}>
                {name}
              </option>
            ))}
          </select>
        </label>
        <button type="submit" className="btn-primary">
          Show alerts
        </button>
      </div>
      <details className="mt-3 text-sm" open={Boolean(filters.from || filters.to || filters.type)}>
        <summary className="inline-block">Dates and kind of park</summary>
        <div className="mt-3 grid gap-x-5 gap-y-3 sm:grid-cols-[12rem_12rem_18rem]">
          <label className={label}>
            From
            <input type="date" name="from" defaultValue={filters.from ?? ''} className="field-control mt-1 font-normal" />
          </label>
          <label className={label}>
            To
            <input type="date" name="to" defaultValue={filters.to ?? ''} className="field-control mt-1 font-normal" />
          </label>
          <label className={label}>
            Kind of park
            <select name="type" defaultValue={filters.type ?? ''} className="field-control field-select mt-1 font-normal">
              <option value="">Any</option>
              {types.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>
          </label>
        </div>
      </details>
    </form>
  )
}
