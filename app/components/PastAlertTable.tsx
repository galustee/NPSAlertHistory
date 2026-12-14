import Link from 'next/link'
import type { AlertRecord } from '@/lib/alert-history'
import CategoryBadge from '@/app/components/CategoryBadge'
import { alertPath } from '@/lib/paths'
import { formatInstantDay } from '@/lib/time'
import { alertSpan } from '@/lib/timeline'

/**
 * Alerts that are no longer posted, one row each. The full wording lives on
 * the alert page, so the park page doesn't ship every past description.
 */
export default function PastAlertTable({ records, parkCode, now }: { records: AlertRecord[]; parkCode: string; now: string }) {
  return (
    <div className="border border-rule bg-surface">
      <table className="w-full border-collapse text-left text-sm">
        <thead>
          <tr className="border-b border-rule-strong bg-paper-raised/50 text-xs font-semibold uppercase tracking-wide text-ink-muted">
            <th scope="col" className="py-2.5 pl-4 pr-3 font-semibold">
              Type
            </th>
            <th scope="col" className="py-2.5 pr-4 font-semibold">
              Alert
            </th>
            <th scope="col" className="hidden py-2.5 pr-4 font-semibold sm:table-cell">
              Seen
            </th>
            <th scope="col" className="hidden py-2.5 pr-4 text-right font-semibold sm:table-cell">
              Versions
            </th>
          </tr>
        </thead>
        <tbody>
          {records.map((alert) => {
            const span = alertSpan(alert, now)
            const from = formatInstantDay(span.start)
            const to = formatInstantDay(span.end)
            const seen = from === to ? from : `${from} to ${span.endKnown ? '' : 'at least '}${to}`
            return (
              <tr key={alert.npsAlertId} className="border-b border-rule align-baseline transition-colors last:border-b-0 hover:bg-paper-raised/45">
                <td className="w-px whitespace-nowrap py-3 pl-4 pr-3">
                  <CategoryBadge category={alert.current.category} />
                </td>
                <td className="w-full py-3 pr-4 text-base">
                  <Link href={alertPath(parkCode, alert.npsAlertId, alert.current.title)} className="font-medium no-underline hover:underline">
                    {alert.current.title}
                  </Link>
                  <span className="tabular mt-0.5 block text-xs text-ink-muted sm:hidden">{seen}</span>
                </td>
                <td className="tabular hidden whitespace-nowrap py-3 pr-4 text-ink-muted sm:table-cell">{seen}</td>
                <td className="tabular hidden whitespace-nowrap py-3 pr-4 text-right text-ink-muted sm:table-cell">
                  {alert.versions.length > 1 ? `${alert.versions.length}` : '1'}
                </td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}
