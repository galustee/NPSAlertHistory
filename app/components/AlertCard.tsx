import Link from 'next/link'
import type { AlertRecord } from '@/lib/alert-history'
import { Overbar } from '@/app/components/CategoryBadge'
import { alertPath } from '@/lib/paths'
import { formatInstantDay } from '@/lib/time'
import { safeExternalUrl } from '@/lib/validation'

/**
 * One alert as a sign panel: a category overbar with versions and the last
 * change, the title, and the NPS wording in full.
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
  const href = alertPath(parkCode, alert.npsAlertId, current.title)
  const Heading = headingLevel === 2 ? 'h2' : 'h3'
  const edited = versions.length > 1
  const sourceUrl = safeExternalUrl(current.url)

  return (
    <article id={`alert-${alert.npsAlertId}`} className="mt-5 scroll-mt-6 border border-rule bg-surface shadow-[0_1px_0_rgba(25,26,23,0.04)]">
      <Overbar category={current.category}>
        {edited ? `${versions.length} versions · changed ${formatInstantDay(current.seenAt)}` : `first seen ${formatInstantDay(current.seenAt)}`}
        {!alert.isActive && ' · no longer posted'}
      </Overbar>
      <div className="px-5 pb-4 pt-3.5">
        <Heading className="text-xl font-bold leading-snug sm:text-2xl">
          <Link href={href} className="no-underline hover:underline">
            {current.title}
          </Link>
        </Heading>
        {current.description && <p className="mt-2.5 whitespace-pre-line font-serif text-[1.0625rem] leading-relaxed text-ink">{current.description}</p>}
        <p className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-rule/70 pt-3 text-sm">
          {edited && (
            <Link href={`${href}#history-heading`} className="font-medium no-underline hover:underline">
              All {versions.length} versions →
            </Link>
          )}
          {!edited && (
            <Link href={href} className="font-medium no-underline hover:underline">
              Alert record →
            </Link>
          )}
          {sourceUrl && (
            <a href={sourceUrl} rel="noopener noreferrer" className="text-ink-muted no-underline hover:text-ink hover:underline">
              Official NPS.gov notice ↗
            </a>
          )}
        </p>
      </div>
    </article>
  )
}
