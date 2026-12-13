import Link from 'next/link'
import type { AlertRecord } from '@/lib/alert-history'
import CategoryBadge from '@/app/components/CategoryBadge'
import Timestamp from '@/app/components/Timestamp'
import { alertPath } from '@/lib/paths'
import { safeExternalUrl } from '@/lib/validation'

/**
 * One alert as a ruled entry in a list: category, title, wording, when it
 * was dated and first captured, and a link to its full history.
 */
export default function AlertCard({
  alert,
  parkCode,
  timeZone,
  headingLevel = 3,
}: {
  alert: AlertRecord
  parkCode: string
  timeZone?: string | null
  headingLevel?: 2 | 3
}) {
  const { current, versions } = alert
  const href = alertPath(parkCode, alert.npsAlertId)
  const sourceUrl = safeExternalUrl(current.url)
  const Heading = headingLevel === 2 ? 'h2' : 'h3'

  return (
    <article id={`alert-${alert.npsAlertId}`} className="scroll-mt-6 border-b border-rule py-6 first:border-t-2 first:border-t-rule-strong">
      <div className="mb-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-ink-muted">
        <CategoryBadge category={current.category} />
        {!alert.isActive && (
          <span className="rounded-sm border border-rule px-1.5 py-0.5 text-xs font-semibold uppercase tracking-wide">
            No longer posted
          </span>
        )}
        {current.npsDate && <Timestamp kind="nps" value={current.npsDate} />}
      </div>

      <Heading className="text-xl font-semibold leading-snug">
        <Link href={href} className="no-underline hover:underline">
          {current.title}
        </Link>
      </Heading>

      {current.description && (
        <p className="mt-2 max-w-3xl whitespace-pre-line font-serif text-[1.0625rem] leading-relaxed text-ink">
          {current.description}
        </p>
      )}

      <div className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-sm text-ink-muted">
        <Timestamp
          kind="seen"
          value={current.seenAt}
          timeZone={timeZone}
          label={versions.length > 1 ? 'This wording first seen' : 'First seen'}
        />
        {versions.length > 1 && (
          <Timestamp kind="seen" value={alert.firstSeenAt} timeZone={timeZone} label="Alert first seen" />
        )}
        {sourceUrl && (
          <a href={sourceUrl} rel="noopener noreferrer" className="text-ink">
            Source on NPS.gov
          </a>
        )}
      </div>

      <p className="mt-3 text-sm font-semibold">
        <Link href={href}>
          {versions.length > 1
            ? `All ${versions.length} wordings and what changed`
            : 'Permanent link and history'}
        </Link>
      </p>
    </article>
  )
}
