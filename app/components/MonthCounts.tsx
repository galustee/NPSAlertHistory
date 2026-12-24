import Link from '@/app/components/Link'

/**
 * A small column chart of counts per month with every value printed, so it
 * reads without hover. Months are 'YYYY-MM'. When `hrefForMonth` is provided,
 * clicking any non-zero month bar toggles filtering to that month.
 */
export default function MonthCounts({
  months,
  counts,
  label,
  activeMonth = null,
  hrefForMonth,
}: {
  months: string[]
  counts: number[]
  label: string
  activeMonth?: string | null
  hrefForMonth?: (month: string) => string
}) {
  const max = Math.max(1, ...counts)
  const name = (m: string) => new Date(m + '-15T12:00:00Z').toLocaleDateString('en-US', { month: 'short', timeZone: 'UTC' })
  return (
    <figure>
      <figcaption className="mb-2 font-mono text-[0.7rem] uppercase tracking-wide text-ink-muted">{label}</figcaption>
      <table className="w-full table-fixed text-xs tabular">
        <tbody>
          <tr className="h-16 align-bottom">
            {counts.map((v, i) => {
              const m = months[i]
              const isSelected = activeMonth === m
              const isDimmed = Boolean(activeMonth && !isSelected)
              const barColor = isSelected ? 'bg-band-accent' : 'bg-chart'
              const content = (
                <>
                  <span className={`block ${isSelected ? 'font-semibold text-ink' : 'text-ink-muted'}`}>{v || ''}</span>
                  <span
                    className={`mx-auto block w-full max-w-6 transition-opacity ${barColor} ${isDimmed ? 'opacity-35 group-hover:opacity-80' : 'group-hover:opacity-80'}`}
                    style={{ height: `${(v / max) * 40}px` }}
                  />
                </>
              )
              return (
                <td key={m} className="px-0.5 text-center">
                  {hrefForMonth && v > 0 ? (
                    <Link
                      href={hrefForMonth(m)}
                      className="group block no-underline"
                      title={isSelected ? `Clear ${name(m)} filter` : `Filter to ${name(m)} (${v})`}
                    >
                      {content}
                    </Link>
                  ) : (
                    content
                  )}
                </td>
              )
            })}
          </tr>
          <tr className="border-t border-rule-strong">
            {months.map((m) => (
              <th
                key={m}
                scope="col"
                className={`pt-1 font-normal ${activeMonth === m ? 'font-semibold text-ink' : 'text-ink-muted'}`}
              >
                {name(m)}
              </th>
            ))}
          </tr>
        </tbody>
      </table>
    </figure>
  )
}
