import Link from 'next/link'
import CategoryBadge from '@/app/components/CategoryBadge'
import { alertPath } from '@/lib/paths'
import type { ChangeWithPark } from '@/lib/queries'
import { formatClock, formatInstantDay, zoneLabel } from '@/lib/time'

/** One change (an alert posted or edited) as a row: time, kind, category, park, title. */
export default function ChangeRow({ change: c, showDate = false }: { change: ChangeWithPark; showDate?: boolean }) {
  return (
    <li className="grid grid-cols-[5rem_1fr] gap-x-4 border-b border-rule py-3 sm:grid-cols-[7rem_1fr]">
      <time
        dateTime={new Date(c.row.fetched_at).toISOString()}
        className="pt-0.5 text-sm text-ink-muted tabular"
        title="When Landlog first saw this change"
      >
        {showDate && (
          <span className="block text-ink">{formatInstantDay(c.row.fetched_at).replace(/, \d{4}$/, '')}</span>
        )}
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
          href={alertPath(c.park.code, c.row.nps_alert_id)}
          className="font-semibold no-underline hover:underline"
        >
          {c.row.title}
        </Link>
        {c.row.description && (
          <p className="mt-1 line-clamp-2 max-w-3xl font-serif text-ink-muted">{c.row.description}</p>
        )}
      </div>
    </li>
  )
}
