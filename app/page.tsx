import type { Metadata } from 'next'
import Link from 'next/link'
import TitleBand from '@/app/components/TitleBand'
import CategoryBadge from '@/app/components/CategoryBadge'
import ChangeRow from '@/app/components/ChangeRow'
import { getRecentChanges, getSiteIndex, type AlertSummary } from '@/lib/queries'
import { CATEGORY_ORDER, categoryStyle } from '@/lib/categories'
import { alertPath } from '@/lib/paths'
import { formatInstantDay } from '@/lib/time'

// Rendered per request; data comes from the five-minute cache in lib/queries.ts.
export const dynamic = 'force-dynamic'

export const metadata: Metadata = { alternates: { canonical: '/' } }

const DAY_MS = 24 * 60 * 60 * 1000

export default async function Home() {
  const [index, changes] = await Promise.all([getSiteIndex(), getRecentChanges(40)])
  const { parks, alerts, activeByCategory } = index
  const active = alerts.filter((a) => a.isActive)
  const parksWithAlerts = parks.filter((p) => p.activeAlerts > 0).length

  const lastDay = changesSince(changes, DAY_MS)
  const shown = lastDay.length >= 5 ? lastDay.slice(0, 12) : changes.slice(0, 8)

  const notable = pickNotable(active)

  return (
    <>
      <TitleBand title="The record of what the parks posted">
        <p>
          The National Park Service shows today&rsquo;s alerts. Landlog keeps every one, with each change to its
          wording, so you can see what was closed, when, and what NPS said about it.
        </p>
      </TitleBand>

      <main id="main" className="mx-auto max-w-5xl px-5 py-10 sm:px-8">
        <section aria-labelledby="now-heading">
          <h2 id="now-heading" className="mb-3 text-sm font-semibold uppercase tracking-wide text-ink-muted">
            Posted now across{' '}
            <span className="tabular">{parksWithAlerts.toLocaleString('en-US')}</span> parks
          </h2>
          <dl className="grid grid-cols-2 border-y-2 border-rule-strong sm:grid-cols-4">
            {CATEGORY_ORDER.map((key) => {
              const style = categoryStyle(key === 'info' ? 'Information' : key === 'closure' ? 'Park Closure' : key)
              return (
                <div key={key} className="py-4 pr-4">
                  <dt>
                    <CategoryBadge category={style.label} />
                  </dt>
                  <dd className="mt-2 text-3xl font-bold tabular">{activeByCategory[key].toLocaleString('en-US')}</dd>
                </div>
              )
            })}
          </dl>
        </section>

        <form action="/parks" className="mt-10 flex max-w-xl gap-2" role="search">
          <label htmlFor="park-q" className="sr-only">
            Find a park
          </label>
          <input
            id="park-q"
            name="q"
            type="search"
            placeholder="Find a park, e.g. Yosemite"
            className="block w-full rounded-none border border-rule-strong bg-paper-raised px-3 py-2 text-base text-ink placeholder:text-ink-muted"
          />
          <button type="submit" className="bg-band px-4 py-2 font-semibold text-band-ink">
            Find
          </button>
        </form>

        <div className="mt-12 grid gap-12 lg:grid-cols-[1fr_18rem]">
          <section aria-labelledby="changes-heading">
            <div className="mb-1 flex items-baseline justify-between gap-4 border-b-2 border-rule-strong pb-2">
              <h2 id="changes-heading" className="text-2xl font-bold">
                {lastDay.length >= 5 ? 'Changed in the last 24 hours' : 'Latest changes'}
              </h2>
              <Link href="/changes" className="shrink-0 text-sm font-semibold">
                All changes
              </Link>
            </div>
            {shown.length === 0 ? (
              <p className="py-6 text-ink-muted">No changes recorded yet.</p>
            ) : (
              <ol>
                {shown.map((c) => (
                  <ChangeRow key={c.row.id} change={c} showDate />
                ))}
              </ol>
            )}
          </section>

          <aside aria-labelledby="notable-heading">
            <h2 id="notable-heading" className="mb-1 border-b-2 border-rule-strong pb-2 text-2xl font-bold">
              Worth a look
            </h2>
            <ul>
              {notable.map(({ label, alert, detail }) => (
                <li key={label} className="border-b border-rule py-4">
                  <p className="text-xs font-semibold uppercase tracking-wide text-ink-muted">{label}</p>
                  <Link href={alertPath(alert.parkCode, alert.npsAlertId)} className="mt-1 block font-semibold leading-snug">
                    {alert.title}
                  </Link>
                  <p className="mt-1 text-sm text-ink-muted">
                    {alert.parkName} · <span className="tabular">{detail}</span>
                  </p>
                </li>
              ))}
            </ul>
            <p className="mt-4 text-sm">
              <Link href="/parks" className="font-semibold">
                Browse all {parks.length.toLocaleString('en-US')} park units
              </Link>
            </p>
          </aside>
        </div>
      </main>
    </>
  )
}

/** Changes first seen within the last `ms` milliseconds. */
function changesSince<T extends { row: { fetched_at: string } }>(changes: T[], ms: number): T[] {
  const since = Date.now() - ms
  return changes.filter((c) => new Date(c.row.fetched_at).getTime() >= since)
}

function pickNotable(active: AlertSummary[]) {
  const out: { label: string; alert: AlertSummary; detail: string }[] = []
  const used = new Set<string>()
  const take = (label: string, alert: AlertSummary | undefined, detail: (a: AlertSummary) => string) => {
    if (!alert || used.has(alert.npsAlertId)) return
    used.add(alert.npsAlertId)
    out.push({ label, alert, detail: detail(alert) })
  }
  take(
    'Most edited, still posted',
    [...active].sort((a, b) => b.versionCount - a.versionCount)[0],
    (a) => `${a.versionCount} wordings`
  )
  take(
    'Longest running',
    [...active].sort((a, b) => a.firstSeenAt.localeCompare(b.firstSeenAt))[0],
    (a) => `first seen ${formatInstantDay(a.firstSeenAt)}`
  )
  take(
    'Newest closure',
    [...active]
      .filter((a) => a.category === 'Park Closure')
      .sort((a, b) => b.firstSeenAt.localeCompare(a.firstSeenAt))[0],
    (a) => `first seen ${formatInstantDay(a.firstSeenAt)}`
  )
  return out
}
