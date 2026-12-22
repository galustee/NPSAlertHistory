import type { AlertVersion } from '@/lib/alert-history'
import { CATEGORY_LABEL } from '@/app/components/AlertRow'
import DiffText from '@/app/components/DiffText'
import { categoryStyle } from '@/lib/categories'
import { formatShortDay } from '@/lib/time'
import { diffStats, wordDiff } from '@/lib/word-diff'

const SHOWN = 6

/** Every wording NPS gave an alert, newest first, each marked up against the one before it. */
export default function VersionList({ versions }: { versions: AlertVersion[] }) {
  const rows = versions.map((v, i) => <Version key={v.id} n={versions.length - i} version={v} previous={versions[i + 1]} />)
  return (
    <>
      <ol className="divide-y divide-rule border-b border-rule">{rows.slice(0, SHOWN)}</ol>
      {rows.length > SHOWN && (
        <details>
          <summary className="border-b border-rule py-3 text-ink-muted hover:text-ink">{rows.length - SHOWN} earlier versions</summary>
          <ol className="divide-y divide-rule border-b border-rule">{rows.slice(SHOWN)}</ol>
        </details>
      )}
    </>
  )
}

function Version({ n, version: v, previous }: { n: number; version: AlertVersion; previous?: AlertVersion }) {
  const title = previous && previous.title !== v.title ? wordDiff(previous.title, v.title) : null
  const body = previous ? wordDiff(previous.description, v.description) : null
  const { added, removed } = body ? diffStats(body) : { added: 0, removed: 0 }
  const category = previous && previous.category !== v.category ? categoryStyle(v.category) : null
  return (
    <li id={`v${n}`} className="scroll-mt-6 gap-x-8 py-5 md:grid md:grid-cols-[9rem_1fr]">
      <p className="mb-1 text-sm text-ink-muted md:mb-0">
        <time dateTime={new Date(v.seenAt).toISOString()} className="text-ink">
          {formatShortDay(v.seenAt)}
        </time>
        {!previous && <span className="ml-2 md:ml-0 md:block">First version</span>}
      </p>
      <div>
        {category && (
          <p className="mb-1 text-sm text-ink-muted">
            Changed to {CATEGORY_LABEL[category.key] ?? category.label}
          </p>
        )}
        {(title || !previous) && (
          <p className="mb-1 font-semibold">{title ? <DiffText segments={title} /> : v.title}</p>
        )}
        {(!body || added + removed > 0) && (
          <p className="whitespace-pre-line font-serif leading-relaxed">{body ? <DiffText segments={body} /> : v.description}</p>
        )}
      </div>
    </li>
  )
}
