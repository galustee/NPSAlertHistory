import DiffText from '@/app/components/DiffText'
import type { AlertVersion } from '@/lib/alert-history'
import { categoryName } from '@/lib/categories'
import { formatClock, formatInstantDay, zoneLabel } from '@/lib/time'
import { wordDiff } from '@/lib/word-diff'

/** Every wording an alert has had, newest first, each marked up against the one before it. */
export default function Wordings({ versions }: { versions: AlertVersion[] }) {
  return (
    <ol className="max-w-[62rem]">
      {versions.map((v, i) => {
        const n = versions.length - i
        const before = versions[i + 1]
        return (
          <li key={v.id} id={`v${n}`} className="scroll-mt-4 border-t border-rule py-4 first:border-0 first:pt-0 sm:grid sm:grid-cols-[11rem_minmax(0,1fr)] sm:gap-x-8">
            <p className="mb-1 text-sm leading-[1.6]">
              <a href={`#v${n}`} className="font-bold no-underline hover:underline">
                <time dateTime={new Date(v.seenAt).toISOString()}>
                  {formatInstantDay(v.seenAt)}
                  <span className="block font-normal text-ink-muted">{formatClock(v.seenAt)} {zoneLabel(v.seenAt)}</span>
                </time>
              </a>
            </p>
            <div className="leading-[1.5]">
              <p className="font-bold">
                {before && before.title !== v.title ? <DiffText segments={wordDiff(before.title, v.title)} /> : v.title}
              </p>
              <p className="whitespace-pre-line break-words">
                {before ? <DiffText segments={wordDiff(before.description, v.description)} /> : v.description}
              </p>
              {before && before.category !== v.category && (
                <p className="text-sm">
                  <del className="diff-del">{categoryName(before.category)}</del>{' '}
                  <ins className="diff-add">{categoryName(v.category)}</ins>
                </p>
              )}
            </div>
          </li>
        )
      })}
    </ol>
  )
}
