import type { Metadata } from 'next'
import Link from 'next/link'
import TitleBand from '@/app/components/TitleBand'
import ChangeRow from '@/app/components/ChangeRow'
import { getChanges, getSiteIndex, type ChangeWithPark } from '@/lib/queries'
import { CATEGORY_NAMES, filtersToQuery, parseChangeFilters, type ChangeFilters } from '@/lib/filters'
import { dayKey, formatDayKey } from '@/lib/time'

// Rendered per request; data comes from the five-minute cache in lib/queries.ts.
export const dynamic = 'force-dynamic'

const PAGE_SIZE = 100

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> }

export async function generateMetadata({ searchParams }: Props): Promise<Metadata> {
  const filters = parseChangeFilters(await searchParams)
  const filtered = Object.keys(filters).length > 0
  const title = 'Changes to National Park alerts'
  const description = 'Every National Park Service alert posted or edited, across every park, as Landlog recorded it.'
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
  const filters = parseChangeFilters(await searchParams)
  const [{ changes, nextBefore }, { parks }] = await Promise.all([getChanges(filters, PAGE_SIZE), getSiteIndex()])
  const types = [...new Set(parks.map((p) => p.group))].sort()
  const parkName = filters.park ? parks.find((p) => p.code === filters.park)?.name : undefined
  const feedQuery = filtersToQuery({ ...filters, before: undefined })

  const days: { key: string; items: ChangeWithPark[] }[] = []
  for (const c of changes) {
    const key = dayKey(c.row.fetched_at)
    const last = days[days.length - 1]
    if (last?.key === key) last.items.push(c)
    else days.push({ key, items: [c] })
  }

  return (
    <>
      <TitleBand title="Changes" kicker={parkName}>
        <p>
          Every alert posted or edited, newest first. Re-dated copies with identical wording are left out. Times are
          when Landlog first saw the change.
        </p>
      </TitleBand>

      <main id="main" className="mx-auto max-w-5xl px-5 py-10 sm:px-8">
        <FilterForm filters={filters} types={types} />

        <p className="mb-8 flex flex-wrap gap-x-4 gap-y-1 text-sm">
          <span className="text-ink-muted">Follow these changes:</span>
          <a href={`/feeds/changes.xml${feedQuery}`}>RSS</a>
          <a href={`/feeds/changes.json${feedQuery}`}>JSON Feed</a>
          <a href={`/api/v1/changes${feedQuery}`}>API</a>
        </p>

        {days.length === 0 && <p className="border-t-2 border-rule-strong py-6 text-ink-muted">No changes match these filters.</p>}
        {days.map((day) => (
          <section key={day.key} aria-labelledby={`day-${day.key}`} className="mb-10">
            <h2
              id={`day-${day.key}`}
              className="sticky top-0 z-10 flex items-baseline justify-between border-b-2 border-rule-strong bg-paper py-2 text-lg font-bold"
            >
              <span>{formatDayKey(day.key)}</span>
              <span className="text-sm font-normal text-ink-muted tabular">
                {day.items.length} {day.items.length === 1 ? 'change' : 'changes'}
              </span>
            </h2>
            <ol>
              {day.items.map((c) => (
                <ChangeRow key={c.row.id} change={c} />
              ))}
            </ol>
          </section>
        ))}

        {nextBefore && (
          <p className="mt-6 text-right">
            <Link href={`/changes${filtersToQuery({ ...filters, before: nextBefore })}`} className="font-semibold" rel="nofollow">
              Older changes
            </Link>
          </p>
        )}
      </main>
    </>
  )
}

function FilterForm({ filters, types }: { filters: ChangeFilters; types: string[] }) {
  const field = 'mt-1 block w-full rounded-none border border-rule-strong bg-paper-raised px-2 py-1.5 text-base text-ink'
  return (
    <form method="get" action="/changes" className="mb-4 grid gap-3 border-y-2 border-rule-strong py-4 sm:grid-cols-3 lg:grid-cols-6">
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
          <option value="">Posted or edited</option>
          <option value="posted">Posted</option>
          <option value="edited">Edited</option>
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
        Park code
        <input name="park" defaultValue={filters.park ?? ''} placeholder="e.g. yose" maxLength={4} className={field} />
      </label>
      <label className="text-sm font-medium">
        From
        <input type="date" name="from" defaultValue={filters.from ?? ''} className={field} />
      </label>
      <label className="text-sm font-medium">
        To
        <input type="date" name="to" defaultValue={filters.to ?? ''} className={field} />
      </label>
      <div className="flex gap-4 sm:col-span-3 lg:col-span-6">
        <button type="submit" className="bg-band px-4 py-2 font-semibold text-band-ink">
          Apply filters
        </button>
        {Object.keys(filters).length > 0 && (
          <Link href="/changes" className="self-center text-sm">
            Clear
          </Link>
        )}
      </div>
    </form>
  )
}
