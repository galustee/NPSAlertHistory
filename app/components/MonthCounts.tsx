/**
 * A small column chart of counts per month with every value printed, so it
 * reads without hover. Months are 'YYYY-MM'.
 */
export default function MonthCounts({ months, counts, label }: { months: string[]; counts: number[]; label: string }) {
  const max = Math.max(1, ...counts)
  const name = (m: string) => new Date(m + '-15T12:00:00Z').toLocaleDateString('en-US', { month: 'short', timeZone: 'UTC' })
  return (
    <figure>
      <figcaption className="mb-1 text-sm text-ink-muted">{label}</figcaption>
      <table className="w-full max-w-2xl table-fixed text-xs tabular">
        <tbody>
          <tr className="h-16 align-bottom">
            {counts.map((v, i) => (
              <td key={months[i]} className="px-0.5 text-center">
                <span className="block text-ink-muted">{v || ''}</span>
                <span className="mx-auto block w-full max-w-6 bg-ink" style={{ height: `${(v / max) * 40}px` }} />
              </td>
            ))}
          </tr>
          <tr className="border-t border-rule-strong">
            {months.map((m) => (
              <th key={m} scope="col" className="pt-1 font-normal text-ink-muted">
                {name(m)}
              </th>
            ))}
          </tr>
        </tbody>
      </table>
    </figure>
  )
}
