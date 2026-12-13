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
  const href = alertPath(parkCode, alert.npsAlertId)
  const Heading = headingLevel === 2 ? 'h2' : 'h3'
  const edited = versions.length > 1
  const sourceUrl = safeExternalUrl(current.url)

  return (
    <article id={`alert-${alert.npsAlertId}`} className="mt-5 scroll-mt-6 border border-rule">
      <Overbar category={current.category}>
        {edited ? `${versions.length} versions · changed ${formatInstantDay(current.seenAt)}` : `first seen ${formatInstantDay(current.seenAt)}`}
        {!alert.isActive && ' · no longer posted'}
      </Overbar>
      <div className="px-5 pb-4 pt-3">
        <Heading className="text-2xl font-semibold leading-tight">
          <Link href={href} className="no-underline hover:underline">
            {current.title}
          </Link>
        </Heading>
        {current.description && <p className="mt-2 whitespace-pre-line font-serif text-[1.0625rem] leading-relaxed">{current.description}</p>}
        <p className="mt-3 flex flex-wrap gap-x-3 text-sm">
          {edited && <Link href={`${href}#history-heading`}>All {versions.length} versions</Link>}
          {!edited && <Link href={href}>Alert page</Link>}
          {sourceUrl && (
            <a href={sourceUrl} rel="noopener noreferrer">
              NPS.gov
            </a>
          )}
        </p>
      </div>
    </article>
  )
}
