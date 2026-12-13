import type { Metadata } from 'next'
import Link from 'next/link'
import TitleBand from '@/app/components/TitleBand'
import CategoryBadge from '@/app/components/CategoryBadge'
import { getRecentChanges, type ChangeWithPark } from '@/lib/queries'
import { dayKey, formatClock, formatDayKey, zoneLabel } from '@/lib/time'

// Rendered per request; data comes from the five-minute cache in lib/queries.ts.
export const dynamic = 'force-dynamic'

const title = 'Latest National Park alerts'
const description = 'New and edited National Park Service alerts across every park, as Landlog recorded them.'

export const metadata: Metadata = {
  title,
  description,
  alternates: { canonical: '/feed' },
  openGraph: { title, description, url: '/feed', type: 'website' },
}

export default async function FeedPage() {
  const changes = await getRecentChanges(100)

  const days: { key: string; items: ChangeWithPark[] }[] = []
  for (const c of changes) {
    const key = dayKey(c.row.fetched_at)
    const last = days[days.length - 1]
    if (last?.key === key) last.items.push(c)
    else days.push({ key, items: [c] })
  }

  return (
    <>
      <TitleBand title="Recent changes">
        <p>
          New alerts and edits to existing ones, across every park, newest first. Re-dated copies with identical
          wording are left out. Times are when Landlog first saw the change.
        </p>
      </TitleBand>

      <main id="main" className="mx-auto max-w-5xl px-5 py-10 sm:px-8">
        {days.length === 0 && <p className="text-ink-muted">No changes recorded yet.</p>}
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
                <li key={c.row.id} className="grid grid-cols-[5rem_1fr] gap-x-4 border-b border-rule py-3 sm:grid-cols-[7rem_1fr]">
                  <time
                    dateTime={new Date(c.row.fetched_at).toISOString()}
                    className="pt-0.5 text-sm text-ink-muted tabular"
                    title="When Landlog first saw this change"
                  >
                    {formatClock(c.row.fetched_at)}{' '}
                    <span className="text-xs">{zoneLabel(c.row.fetched_at)}</span>
                  </time>
                  <div className="min-w-0">
                    <div className="mb-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
                      <span className="font-semibold uppercase tracking-wide text-xs text-ink">
                        {c.kind === 'posted' ? 'Posted' : 'Edited'}
                      </span>
                      <CategoryBadge category={c.row.category} />
                      <Link href={`/parks/${c.park.code}`} className="text-ink-muted">
                        {c.park.name}
                      </Link>
                    </div>
                    <Link
                      href={`/parks/${c.park.code}?alertId=${encodeURIComponent(c.row.nps_alert_id)}#alert-${c.row.nps_alert_id}`}
                      className="font-semibold no-underline hover:underline"
                    >
                      {c.row.title}
                    </Link>
                    {c.row.description && (
                      <p className="mt-1 line-clamp-2 max-w-3xl font-serif text-ink-muted">{c.row.description}</p>
                    )}
                  </div>
                </li>
              ))}
            </ol>
          </section>
        ))}
      </main>
    </>
  )
}
