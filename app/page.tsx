import type { Metadata } from 'next'
import Link from 'next/link'
import TitleBand from '@/app/components/TitleBand'
import ChangeList from '@/app/components/ChangeList'
import { getRecentChanges, getSiteIndex } from '@/lib/queries'
import { CATEGORY_ORDER } from '@/lib/categories'
import { RECORD_START_DAY } from '@/lib/timeline'
import { formatDayKey } from '@/lib/time'

// Rendered per request; data comes from the five-minute cache in lib/queries.ts.
export const dynamic = 'force-dynamic'

export const metadata: Metadata = { alternates: { canonical: '/' } }

const DAY_MS = 24 * 60 * 60 * 1000
const fmt = (n: number) => n.toLocaleString('en-US')
const SHORT = { closure: 'Closure', danger: 'Danger', caution: 'Caution', info: 'Information', other: 'Other' } as const

export default async function Home() {
  const [index, changes] = await Promise.all([getSiteIndex(), getRecentChanges(60)])
  const { parks, activeByCategory } = index
  const postedNow = parks.reduce((n, p) => n + p.activeAlerts, 0)
  const parksWithAlerts = parks.filter((p) => p.activeAlerts > 0).length

  const lastDay = changesSince(changes, DAY_MS)
  const shown = lastDay.length >= 5 ? lastDay : changes.slice(0, 15)
  const newCount = lastDay.filter((c) => c.kind === 'posted').length

  return (
    <>
      <TitleBand title="National Park alerts">
        <p className="tabular">
          {fmt(postedNow)} posted now at {fmt(parksWithAlerts)} parks. Every version recorded since {formatDayKey(RECORD_START_DAY)}.
        </p>
      </TitleBand>

      <main id="main" className="mx-auto max-w-5xl px-5 py-8 sm:px-8">
        <ul aria-label="Posted now by category" className="grid grid-cols-2 border-l border-t border-rule sm:grid-cols-4">
          {CATEGORY_ORDER.map((key) => (
            <li key={key} className="border-b border-r border-rule">
              <Link href={`/changes?category=${key}`} className="flex min-h-14 items-center gap-3 px-4 py-3 no-underline hover:bg-paper-raised">
                <span aria-hidden="true" className="h-3 w-3 shrink-0" style={{ background: `var(--cat-${key})` }} />
                <span className="font-display text-3xl font-bold tabular">{fmt(activeByCategory[key])}</span>
                <span className="text-sm underline">{SHORT[key]}</span>
              </Link>
            </li>
          ))}
        </ul>
        <p className="mt-1 text-sm text-ink-muted">Posted now, by NPS category.</p>

        <form action="/parks" role="search" className="mt-8">
          <label htmlFor="park-q" className="sr-only">
            Find a park
          </label>
          <div className="flex gap-2">
            <input
              id="park-q"
              name="q"
              type="search"
              list="home-park-names"
              autoComplete="off"
              placeholder="Find a park: Yosemite, Acadia, Blue Ridge…"
              className="block min-h-12 w-full rounded-none border-2 border-rule-strong bg-paper px-3 text-lg text-ink placeholder:text-ink-muted"
            />
            <datalist id="home-park-names">
              {parks.map((p) => (
                <option key={p.code} value={p.name} />
              ))}
            </datalist>
            <button type="submit" className="min-h-12 bg-ink px-6 font-display text-lg font-bold text-paper">
              Go
            </button>
          </div>
        </form>

        <section aria-labelledby="changes-heading" className="mt-12">
          <div className="mb-2 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
            <h2 id="changes-heading" className="text-2xl font-bold">
              {lastDay.length >= 5 ? 'Last 24 hours' : 'Latest changes'}
            </h2>
            <p className="text-sm text-ink-muted tabular">
              {lastDay.length >= 5 && `${fmt(newCount)} new, ${fmt(lastDay.length - newCount)} edited. `}
              <Link href="/changes">All changes →</Link>
            </p>
          </div>
          {shown.length === 0 ? <p className="py-6 text-ink-muted">No changes recorded yet.</p> : <ChangeList changes={shown} headingLevel={3} />}
        </section>
      </main>
    </>
  )
}

/** Changes first seen within the last `ms` milliseconds. */
function changesSince<T extends { row: { fetched_at: string } }>(changes: T[], ms: number): T[] {
  const since = Date.now() - ms
  return changes.filter((c) => new Date(c.row.fetched_at).getTime() >= since)
}
