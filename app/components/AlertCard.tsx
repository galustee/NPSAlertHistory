import Link from 'next/link'
import type { AlertRecord } from '@/lib/alert-history'
import CategoryBadge from '@/app/components/CategoryBadge'
import { alertPath } from '@/lib/paths'
import { formatInstantDay } from '@/lib/time'

/**
 * One alert in a list: a meta line (category, one date, versions), the title,
 * and the NPS wording in full. Every other date is on the alert page.
 */
export default function AlertCard({
  alert,
  parkCode,
  headingLevel = 3,
}: {
  alert: AlertRecord
  parkCode: string
  headingLevel?: 2 | 3
}) {
  const { current, versions } = alert
  const href = alertPath(parkCode, alert.npsAlertId)
  const Heading = headingLevel === 2 ? 'h2' : 'h3'
  const edited = versions.length > 1

  return (
    <article id={`alert-${alert.npsAlertId}`} className="scroll-mt-6 border-b border-rule py-5">
      <p className="mb-1 flex flex-wrap items-center gap-x-2 text-sm text-ink-muted">
        <CategoryBadge category={current.category} />
        <span aria-hidden="true">·</span>
        <span className="tabular" title="When Landlog captured it, US Eastern time">
          {edited ? 'Changed' : 'First seen'} {formatInstantDay(current.seenAt)}
        </span>
        {edited && (
          <>
            <span aria-hidden="true">·</span>
            <Link href={`${href}#history-heading`}>{versions.length} versions</Link>
          </>
        )}
        {!alert.isActive && (
          <>
            <span aria-hidden="true">·</span>
            <span>No longer posted</span>
          </>
        )}
      </p>

      <Heading className="text-xl font-semibold leading-snug">
        <Link href={href} className="no-underline hover:underline">
          {current.title}
        </Link>
      </Heading>

      {current.description && <p className="mt-2 whitespace-pre-line font-serif text-[1.0625rem] leading-relaxed text-ink">{current.description}</p>}
    </article>
  )
}
