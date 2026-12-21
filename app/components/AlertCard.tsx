import Link from 'next/link'
import type { AlertRecord } from '@/lib/alert-history'
import { categoryStyle } from '@/lib/categories'
import { alertPath } from '@/lib/paths'
import { formatInstantDay } from '@/lib/time'
import { safeExternalUrl } from '@/lib/validation'

const SHORT: Record<string, string> = {
  closure: 'Closure',
  danger: 'Danger',
  caution: 'Caution',
  info: 'Info',
  other: 'Other',
}

/**
 * One alert as a frameless editorial notice with a category accent stripe,
 * concise metadata, and verbatim NPS prose.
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
  const { current } = alert
  const href = alertPath(parkCode, alert.npsAlertId, current.title)
  const Heading = headingLevel === 2 ? 'h2' : 'h3'
  const sourceUrl = safeExternalUrl(current.url)
  const style = categoryStyle(current.category)

  return (
    <article
      id={`alert-${alert.npsAlertId}`}
      className="scroll-mt-6 py-5"
    >
      <p className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-ink-muted tabular">
        <span className="inline-flex items-center gap-1.5 font-semibold text-ink">
          <span
            aria-hidden="true"
            className="h-2 w-2 shrink-0 rounded-full"
            style={{ background: `var(--cat-${style.key})` }}
          />
          {SHORT[style.key] ?? style.label}
        </span>
        <span>First seen {formatInstantDay(alert.firstSeenAt)}</span>
        {!alert.isActive && (
          <span>No longer posted</span>
        )}
      </p>
      <Heading className="mt-1.5 max-w-3xl text-lg font-semibold leading-snug sm:text-xl">
        <Link href={href} className="no-underline hover:underline">
          {current.title}
        </Link>
      </Heading>
      {current.description && (
        <p className="mt-2 max-w-3xl whitespace-pre-line text-[1.02rem] leading-relaxed text-ink">
          {current.description}
        </p>
      )}
      <p className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs">
        <Link href={href} className="font-medium no-underline hover:underline">
          Full record
        </Link>
        {sourceUrl && (
          <a href={sourceUrl} rel="noopener noreferrer" className="text-ink-muted no-underline hover:text-ink hover:underline">
            Official NPS.gov notice
          </a>
        )}
      </p>
    </article>
  )
}
