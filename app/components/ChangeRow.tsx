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
export default function ChangeRow({ change: c, showPark = true }: { change: ChangeWithPark; showPark?: boolean }) {
  const edit = c.kind === 'edited' && c.previous ? wordDiff(c.previous.description ?? '', c.row.description ?? '') : null
  const stats = edit ? diffStats(edit) : null
  const titleChanged = c.kind === 'edited' && c.previous && c.previous.title !== c.row.title
  return (
    <li className="border-b border-rule py-3">
      <p className="flex flex-wrap items-center gap-x-2 text-sm text-ink-muted">
        <span className="font-semibold text-ink">{c.kind === 'posted' ? 'New' : 'Edited'}</span>
        <span aria-hidden="true">·</span>
        <CategoryBadge category={c.row.category} />
        {showPark && (
          <>
            <span aria-hidden="true">·</span>
            <Link href={`/parks/${c.park.code}`} className="text-ink-muted">
              {c.park.name}
            </Link>
          </>
        )}
        {stats && (stats.added > 0 || stats.removed > 0) && (
          <>
            <span aria-hidden="true">·</span>
            <span className="tabular">
              +{stats.added} −{stats.removed} words
            </span>
          </>
        )}
      </p>
      <Link href={alertPath(c.park.code, c.row.nps_alert_id)} className="mt-1 block font-semibold leading-snug no-underline hover:underline">
        {c.row.title}
      </Link>
      {titleChanged && c.previous && (
        <p className="mt-0.5 text-sm text-ink-muted">
          Was: <del className="diff-del">{c.previous.title}</del>
        </p>
      )}
      {edit && stats && (stats.added > 0 || stats.removed > 0) ? (
        <p className="mt-1 max-w-3xl font-serif leading-relaxed text-ink">
          <DiffText segments={diffExcerpt(edit)} />
        </p>
      ) : (
        c.row.description && <p className="mt-1 line-clamp-3 max-w-3xl font-serif leading-relaxed text-ink">{c.row.description}</p>
      )}
    </li>
  )
}
