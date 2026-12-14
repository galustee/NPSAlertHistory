import Link from 'next/link'
import CategoryBadge from '@/app/components/CategoryBadge'
import DiffText from '@/app/components/DiffText'
import { alertPath } from '@/lib/paths'
import type { ChangeWithPark } from '@/lib/queries'
import { diffExcerpt, diffStats, wordDiff } from '@/lib/word-diff'

/**
 * One change as a row: a meta line (kind, category, park), the title, then
 * the NPS text for a new alert, or what changed for an edit.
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
  return (
    <li className="border-b border-rule/80 px-4 py-3.5 last:border-b-0 hover:bg-paper-raised/40 transition-colors">
      <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-ink-muted">
        <CategoryBadge category={c.row.category} />
        {showPark && (
          <span className="flex flex-wrap items-center gap-x-1">
            <Link href={`/parks/${c.park.code}`} className="font-medium text-ink no-underline hover:underline">
              {c.park.name}
            </Link>
            {extraParks.map((ep) => (
              <span key={ep.code}>
                <span aria-hidden="true">,&nbsp;</span>
                <Link href={`/parks/${ep.code}`} className="font-medium text-ink no-underline hover:underline">
                  {ep.name}
                </Link>
              </span>
            ))}
          </span>
        )}
        {showPark && <span aria-hidden="true">·</span>}
        <span className="capitalize">{c.kind === 'posted' ? 'new' : 'edited'}</span>
        {stats && (stats.added > 0 || stats.removed > 0) && (
          <>
            <span aria-hidden="true">·</span>
            <span className="font-mono text-xs tabular">
              +{stats.added} −{stats.removed}w
            </span>
          </>
        )}
      </p>
      <Link href={alertPath(c.park.code, c.row.nps_alert_id, c.row.title)} className="mt-1.5 block text-base font-semibold leading-snug no-underline hover:underline">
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
