import Link from 'next/link'
import type { AlertVersion } from '@/lib/alert-history'
import { categoryStyle } from '@/lib/categories'
import { alertPath } from '@/lib/paths'
import { safeExternalUrl } from '@/lib/validation'

/** One alert in NPS's own words: category, date, title, text. */
export default function AlertCard({
  wording,
  npsAlertId,
  parkCode,
  when,
}: {
  wording: Pick<AlertVersion, 'title' | 'description' | 'category' | 'url'>
  npsAlertId: string
  parkCode: string
  /** "Posted Jan 9", in the same line as the category. */
  when: string
}) {
  const style = categoryStyle(wording.category)
  const sourceUrl = safeExternalUrl(wording.url)
  return (
    <article className="border-b border-rule py-5">
      <p className="flex items-baseline gap-2 text-sm">
        <span aria-hidden="true" className="h-2.5 w-2.5 shrink-0 self-center rounded-full" style={{ background: `var(--cat-${style.key})` }} />
        <span className="font-medium">{style.key === 'closure' ? 'Closure' : style.label}</span>
        <span className="ml-auto shrink-0 text-ink-muted">{when}</span>
      </p>
      <h3 className="mt-1.5 max-w-3xl text-xl font-semibold leading-snug">
        <Link href={alertPath(parkCode, npsAlertId, wording.title)} className="no-underline hover:underline">
          {wording.title}
        </Link>
      </h3>
      <p className="mt-2 max-w-3xl whitespace-pre-line font-serif text-[1.0625rem] leading-relaxed">
        {wording.description}
        {sourceUrl && (
          <>
            {' '}
            <a href={sourceUrl} rel="noopener noreferrer" className="whitespace-nowrap font-sans text-sm text-ink-muted hover:text-ink">
              nps.gov
            </a>
          </>
        )}
      </p>
    </article>
  )
}
