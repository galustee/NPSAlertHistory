import Link from '@/app/components/Link'
import DiffText from '@/app/components/DiffText'
import { categoryStyle } from '@/lib/categories'
import { alertPath } from '@/lib/paths'
import type { ChangeWithPark } from '@/lib/queries'
import { formatClock } from '@/lib/time'
import { diffExcerpt, diffStats, wordDiff } from '@/lib/word-diff'

const SHORT: Record<string, string> = {
  closure: 'Closure',
  danger: 'Danger',
  caution: 'Caution',
  info: 'Info',
  other: 'Other',
}

/**
 * One alert log row: category dot, park name(s), timestamp, title, and NPS text.
 */
export default function ChangeRow({
  change: c,
  showPark = true,
  extraParks = [],
}: {
  change: ChangeWithPark
  showPark?: boolean
  extraParks?: { code: string; name: string; alertId: string }[]
}) {
  const edit = c.kind === 'edited' && c.previous ? wordDiff(c.previous.description ?? '', c.row.description ?? '') : null
  const stats = edit ? diffStats(edit) : null
  const titleChanged = c.kind === 'edited' && c.previous && c.previous.title !== c.row.title
  const style = categoryStyle(c.row.category)

  return (
    <li className="py-3.5 transition-colors">
      <p className="flex flex-wrap items-center gap-x-2 gap-y-0.5 font-mono text-xs text-ink-muted tabular">
        <span className="inline-flex items-center gap-1.5 text-ink">
          <span
            aria-hidden="true"
            className="h-2 w-2 shrink-0 rounded-full"
            style={{ background: `var(--cat-${style.key})` }}
          />
          {SHORT[style.key] ?? style.label}
        </span>
        {showPark && (
          <>
            <span aria-hidden="true">·</span>
            <span className="flex flex-wrap items-center gap-x-1 font-sans">
              <Link href={`/parks/${c.park.code}`} className="font-medium text-ink-muted no-underline hover:text-ink hover:underline">
                {c.park.name}
              </Link>
              {extraParks.map((ep) => (
                <span key={ep.code}>
                  <span aria-hidden="true">,&nbsp;</span>
                  <Link href={`/parks/${ep.code}`} className="font-medium text-ink-muted no-underline hover:text-ink hover:underline">
                    {ep.name}
                  </Link>
                </span>
              ))}
            </span>
          </>
        )}
        <span aria-hidden="true">·</span>
        <time dateTime={new Date(c.row.fetched_at).toISOString()}>{formatClock(c.row.fetched_at)}</time>
      </p>
      <Link href={alertPath(c.park.code, c.row.nps_alert_id, c.row.title)} className="mt-1 block text-base font-semibold leading-snug no-underline hover:underline">
        {c.row.title}
      </Link>
      {titleChanged && c.previous && (
        <p className="mt-0.5 text-sm text-ink-muted">
          Was: <del className="diff-del">{c.previous.title}</del>
        </p>
      )}
      {edit && stats && (stats.added > 0 || stats.removed > 0) ? (
        <p className="mt-1.5 max-w-3xl font-serif text-[0.975rem] leading-relaxed text-ink">
          <DiffText segments={diffExcerpt(edit)} />
        </p>
      ) : (
        c.row.description && <p className="mt-1.5 line-clamp-3 max-w-3xl font-serif text-[0.975rem] leading-relaxed text-ink">{c.row.description}</p>
      )}
    </li>
  )
}
