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
    <table className="w-full border-t-2 border-rule-strong text-sm">
      <thead className="sr-only">
        <tr>
          <th scope="col">Type</th>
          <th scope="col">Title</th>
          <th scope="col">Seen</th>
          <th scope="col">Versions</th>
        </tr>
      </thead>
      <tbody>
        {records.map((alert) => {
          const span = alertSpan(alert, now)
          const from = formatInstantDay(span.start)
          const to = formatInstantDay(span.end)
          const seen = from === to ? from : `${from} to ${span.endKnown ? '' : 'at least '}${to}`
          return (
            <tr key={alert.npsAlertId} className="border-b border-rule align-baseline">
              <td className="w-px whitespace-nowrap py-3 pr-4">
                <CategoryBadge category={alert.current.category} />
              </td>
              <td className="w-full py-3 pr-4 text-base">
                <Link href={alertPath(parkCode, alert.npsAlertId)} className="no-underline hover:underline">
                  {alert.current.title}
                </Link>
                <span className="tabular mt-0.5 block text-sm text-ink-muted sm:hidden">{seen}</span>
              </td>
              <td className="tabular hidden whitespace-nowrap py-3 pr-3 text-ink-muted sm:table-cell">{seen}</td>
              <td className="tabular hidden whitespace-nowrap py-3 text-right text-ink-muted sm:table-cell">
                {alert.versions.length > 1 ? `${alert.versions.length} versions` : ''}
              </td>
            </tr>
          )
        })}
      </tbody>
    </table>
  )
}
