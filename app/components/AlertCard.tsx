import type { AlertRecord } from '@/lib/alert-history'
import CategoryBadge from '@/app/components/CategoryBadge'
import Timestamp from '@/app/components/Timestamp'
import { safeExternalUrl } from '@/lib/validation'

/**
 * One alert as a ruled entry in a list: category, title, wording, when it
 * was dated and first captured, and every earlier wording on demand.
 */
export default function AlertCard({
  alert,
  timeZone,
  headingLevel = 3,
}: {
  alert: AlertRecord
  timeZone?: string | null
  headingLevel?: 2 | 3
}) {
  const { current, versions } = alert
  const earlier = versions.slice(1)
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

      <Heading className="text-xl font-semibold leading-snug text-ink">{current.title}</Heading>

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

      {earlier.length > 0 && (
        <details className="group mt-4">
          <summary className="inline-flex items-center gap-2 text-sm font-semibold text-ink">
            <span aria-hidden="true" className="disclosure-icon inline-block transition-transform">
              ▸
            </span>
            {earlier.length === 1 ? '1 earlier wording' : `${earlier.length} earlier wordings`}
          </summary>
          <ol className="mt-3 border-l-2 border-rule pl-5">
            {earlier.map((v) => (
              <li key={v.id} className="py-3">
                <div className="mb-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-ink-muted">
                  <Timestamp kind="seen" value={v.seenAt} timeZone={timeZone} />
                  {v.npsDate && <Timestamp kind="nps" value={v.npsDate} />}
                  {v.category !== current.category && <CategoryBadge category={v.category} />}
                </div>
                {v.title !== current.title && <p className="font-semibold text-ink">{v.title}</p>}
                <p className="max-w-3xl whitespace-pre-line font-serif leading-relaxed text-ink">{v.description}</p>
              </li>
            ))}
          </ol>
        </details>
      )}
    </article>
  )
}
