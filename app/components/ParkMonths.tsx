import Link from 'next/link'
import type { ParkMonthBar } from '@/lib/analytics'
import { CATEGORY_ORDER } from '@/lib/categories'

const monthName = (ym: string, month: 'short' | 'long') =>
  new Date(ym + '-15T12:00:00Z').toLocaleDateString('en-US', { month, timeZone: 'UTC' })

function monthQuery(ym: string): string {
  const [y, m] = ym.split('-').map(Number)
  return `from=${ym}-01&to=${ym}-${String(new Date(Date.UTC(y, m, 0)).getUTCDate()).padStart(2, '0')}`
}

/** A park's new alerts by month, stacked by category. Each bar opens that month's alerts. */
export default function ParkMonths({ months, parkCode }: { months: ParkMonthBar[]; parkCode: string }) {
  const max = Math.max(1, ...months.map((m) => m.total))
  return (
    <ol className="grid gap-1" style={{ gridTemplateColumns: `repeat(${months.length}, minmax(0, 1fr))` }}>
      {months.map((m) => {
        const text = `${monthName(m.month, 'long')}: ${m.total}`
        const bar = (
          <>
            <span className="flex h-28 flex-col justify-end border-b border-rule-strong" aria-hidden="true">
              <span className="text-xs text-ink-muted">{m.total > 0 && m.total}</span>
              {CATEGORY_ORDER.map((k) =>
                k !== 'other' && m[k] > 0 ? (
                  <span key={k} style={{ height: `${(m[k] / max) * 80}%`, background: `var(--cat-${k})` }} />
                ) : null
              )}
            </span>
            <span className="mt-1 block text-xs text-ink-muted" aria-hidden="true">
              {monthName(m.month, 'short').slice(0, 1)}
            </span>
          </>
        )
        return (
          <li key={m.month} className="text-center">
            {m.total > 0 ? (
              <Link href={`/changes?park=${parkCode}&${monthQuery(m.month)}`} title={text} aria-label={text} className="block no-underline hover:opacity-80">
                {bar}
              </Link>
            ) : (
              <span className="block">{bar}</span>
            )}
          </li>
        )
      })}
    </ol>
  )
}
