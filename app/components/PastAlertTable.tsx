import Link from '@/app/components/Link'
import type { AlertRecord } from '@/lib/alert-history'
import { categoryStyle } from '@/lib/categories'
import { alertPath } from '@/lib/paths'
import { formatInstantDay } from '@/lib/time'
import { alertSpan } from '@/lib/timeline'

const SHORT: Record<string, string> = {
  closure: 'Closure',
  danger: 'Danger',
  caution: 'Caution',
  info: 'Info',
  other: 'Other',
}

/**
 * Alerts that are no longer posted, one row each. The full wording lives on
 * the alert page, so the park page doesn't ship every past description.
 */
export default function PastAlertTable({ records, parkCode, now }: { records: AlertRecord[]; parkCode: string; now: string }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full border-collapse text-left text-sm">
        <thead>
          <tr className="border-b border-rule-strong font-mono text-[0.7rem] font-medium uppercase tracking-wide text-ink-muted">
            <th scope="col" className="py-2 pr-4 font-medium">
              Type
            </th>
            <th scope="col" className="py-2 pr-4 font-medium">
              Alert
            </th>
            <th scope="col" className="hidden py-2 text-right font-medium sm:table-cell">
              Seen
            </th>
          </tr>
        </thead>
        <tbody>
          {records.map((alert) => {
            const span = alertSpan(alert, now)
            const from = formatInstantDay(span.start)
            const to = formatInstantDay(span.end)
            const seen = from === to ? from : `${from} to ${span.endKnown ? '' : 'at least '}${to}`
            const style = categoryStyle(alert.current.category)
            return (
              <tr key={alert.npsAlertId} className="border-b border-rule align-baseline transition-colors hover:bg-paper-raised/45">
                <td className="w-px whitespace-nowrap py-2.5 pr-4 font-mono text-xs text-ink-muted">
                  <span className="inline-flex items-center gap-1.5">
                    <span
                      aria-hidden="true"
                      className="h-2 w-2 shrink-0 rounded-full"
                      style={{ background: `var(--cat-${style.key})` }}
                    />
                    {SHORT[style.key] ?? style.label}
                  </span>
                </td>
                <td className="w-full py-2.5 pr-4">
                  <Link href={alertPath(parkCode, alert.npsAlertId, alert.current.title)} className="font-medium no-underline hover:underline">
                    {alert.current.title}
                  </Link>
                  <span className="tabular mt-0.5 block font-mono text-xs text-ink-muted sm:hidden">{seen}</span>
                </td>
                <td className="tabular hidden whitespace-nowrap py-2.5 text-right font-mono text-xs text-ink-muted sm:table-cell">{seen}</td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}
