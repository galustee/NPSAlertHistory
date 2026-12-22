import Link from 'next/link'
import AlertRow from '@/app/components/AlertRow'
import DiffText from '@/app/components/DiffText'
import { alertPath, parkPath } from '@/lib/paths'
import type { ChangeWithPark } from '@/lib/queries'
import { diffExcerpt, diffStats, wordDiff } from '@/lib/word-diff'

/** One alert in the log. An edited one shows what changed instead of the text. */
export default function ChangeRow({
  change: c,
  showPark = true,
  extraParks = [],
}: {
  change: ChangeWithPark
  showPark?: boolean
  extraParks?: { code: string; name: string }[]
}) {
  const edit = c.kind === 'edited' && c.previous ? wordDiff(c.previous.description ?? '', c.row.description ?? '') : null
  const stats = edit ? diffStats(edit) : null
  const titleChanged = c.kind === 'edited' && c.previous && c.previous.title !== c.row.title
  const text = 'mt-1 font-serif leading-relaxed'

  return (
    <AlertRow
      category={c.row.category}
      href={alertPath(c.park.code, c.row.nps_alert_id, c.row.title)}
      title={c.row.title}
      place={
        showPark &&
        [c.park, ...extraParks].map((p, i) => (
          <span key={p.code}>
            {i > 0 && ', '}
            <Link href={parkPath(p.code)} className="no-underline hover:underline">
              {p.name}
            </Link>
          </span>
        ))
      }
    >
      {titleChanged && c.previous && (
        <p className="mt-0.5 text-sm text-ink-muted">
          Was <del className="diff-del">{c.previous.title}</del>
        </p>
      )}
      {edit && stats && (stats.added > 0 || stats.removed > 0) ? (
        <p className={text}>
          <DiffText segments={diffExcerpt(edit)} />
        </p>
      ) : (
        c.row.description && <p className={`${text} line-clamp-3`}>{c.row.description}</p>
      )}
    </AlertRow>
  )
}
