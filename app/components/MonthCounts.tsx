import Link from 'next/link'

const name = (m: string) => new Date(m + '-15T12:00:00Z').toLocaleDateString('en-US', { month: 'short', timeZone: 'UTC' })

/** Counts per month ('YYYY-MM') with every value printed. Clicking a month filters to it, or clears it. */
export default function MonthCounts({
  months,
  counts,
  activeMonth,
  hrefForMonth,
}: {
  months: string[]
  counts: number[]
  activeMonth: string | null
  hrefForMonth: (month: string) => string
}) {
  const max = Math.max(1, ...counts)
  return (
    <ol className="grid max-w-3xl gap-1.5" style={{ gridTemplateColumns: `repeat(${months.length}, minmax(0, 1fr))` }}>
      {months.map((m, i) => {
        const v = counts[i]
        const on = activeMonth === m
        const bar = (
          <>
            <span className="flex h-20 flex-col justify-end border-b border-rule-strong">
              <span className={`text-sm ${on ? 'font-semibold text-ink' : 'text-ink-muted'}`}>{v > 0 && v}</span>
              <span className={on || !activeMonth ? 'bg-chart' : 'bg-chart opacity-40'} style={{ height: `${(v / max) * 70}%` }} />
            </span>
            <span className={`mt-1 block text-sm ${on ? 'font-semibold text-ink' : 'text-ink-muted'}`}>{name(m)}</span>
          </>
        )
        return (
          <li key={m} className="text-center">
            {v > 0 ? (
              <Link href={hrefForMonth(m)} aria-current={on ? 'true' : undefined} className="block no-underline hover:opacity-80">
                {bar}
              </Link>
            ) : (
              bar
            )}
          </li>
        )
      })}
    </ol>
  )
}
