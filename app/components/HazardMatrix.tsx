'use client'

import Link from 'next/link'
import { useMemo, useState } from 'react'
import type { HazardCalendar } from '@/lib/hazards'

const fmt = (n: number) => n.toLocaleString('en-US')

function monthShort(ym: string) {
  return new Date(ym + '-15T12:00:00Z').toLocaleDateString('en-US', { month: 'short', timeZone: 'UTC' })
}

/**
 * Diagonal-sorted seasonal hazard matrix:
 * - Rows sorted by peak month (Jan -> Dec) so seasonal waves read cleanly.
 * - Toggle between "Peak per hazard" (row-normalized) and "Absolute count" (global scale).
 * - Every non-zero cell links directly to /search?q=<hazard>&month=<YYYY-MM>.
 */
export default function HazardMatrix({ hazards, partialMonthNote }: { hazards: HazardCalendar; partialMonthNote?: string }) {
  const [scale, setScale] = useState<'row' | 'global'>('row')

  const sortedRows = useMemo(() => {
    return [...hazards.rows].sort((a, b) => {
      if (a.total === 0 && b.total === 0) return a.label.localeCompare(b.label)
      if (a.total === 0) return 1
      if (b.total === 0) return -1
      const peakA = a.counts.indexOf(Math.max(...a.counts))
      const peakB = b.counts.indexOf(Math.max(...b.counts))
      if (peakA !== peakB) return peakA - peakB
      return b.total - a.total
    })
  }, [hazards.rows])

  const globalMax = useMemo(
    () => Math.max(1, ...hazards.rows.flatMap((r) => r.counts)),
    [hazards.rows]
  )

  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <p className="max-w-2xl text-sm text-ink-muted">
          New alerts each month mentioning each hazard (excluding place names like Hurricane Ridge or Bear Lake), ordered by peak month.
          {partialMonthNote ? ` ${partialMonthNote}` : ''} Click any cell to search that month.
        </p>

        <div role="group" aria-label="Heatmap color scale" className="inline-flex shrink-0 border border-rule bg-surface text-xs">
          <button
            type="button"
            aria-pressed={scale === 'row'}
            onClick={() => setScale('row')}
            className={`cursor-pointer px-2.5 py-1.5 font-medium transition-colors ${
              scale === 'row' ? 'bg-band text-band-ink' : 'text-ink-muted hover:text-ink'
            }`}
          >
            Peak per hazard
          </button>
          <button
            type="button"
            aria-pressed={scale === 'global'}
            onClick={() => setScale('global')}
            className={`cursor-pointer border-l border-rule px-2.5 py-1.5 font-medium transition-colors ${
              scale === 'global' ? 'bg-band text-band-ink' : 'text-ink-muted hover:text-ink'
            }`}
          >
            Absolute count
          </button>
        </div>
      </div>

      <div className="overflow-x-auto border border-rule bg-surface py-3 sm:py-4">
        <table className="w-full min-w-[640px] border-collapse text-sm tabular">
          <thead>
            <tr>
              <th
                scope="col"
                className="sticky left-0 z-10 bg-surface py-1.5 pl-3 pr-3 text-left text-xs font-semibold uppercase tracking-wide text-ink-muted shadow-[1px_0_0_var(--rule)] sm:pl-4 sm:shadow-none"
              >
                Hazard
              </th>
              {hazards.months.map((m) => (
                <th key={m} scope="col" className="w-[6.8%] py-1.5 text-center font-normal text-ink-muted">
                  {monthShort(m)}
                </th>
              ))}
              <th scope="col" className="py-1.5 pl-3 pr-3 text-right font-normal text-ink-muted sm:pr-4">
                Total
              </th>
            </tr>
          </thead>
          <tbody>
            {sortedRows.map((row) => {
              const rowMax = Math.max(1, ...row.counts)
              const denom = scale === 'row' ? rowMax : globalMax
              return (
                <tr key={row.label} className="group">
                  <th
                    scope="row"
                    className="sticky left-0 z-10 whitespace-nowrap bg-surface py-1 pl-3 pr-3 text-left font-medium shadow-[1px_0_0_var(--rule)] sm:pl-4 sm:shadow-none"
                  >
                    <Link href={`/search?q=${encodeURIComponent(row.search)}`} className="no-underline hover:underline">
                      {row.label}
                    </Link>
                  </th>
                  {row.counts.map((v, i) => {
                    const share = v / denom
                    const month = hazards.months[i]
                    const cellBg = v
                      ? `color-mix(in oklab, var(--band) ${Math.round(14 + share * 84)}%, var(--surface))`
                      : undefined
                    const cellColor = share > 0.45 ? 'var(--band-ink)' : v ? 'var(--ink)' : 'var(--ink-muted)'
                    return (
                      <td
                        key={month}
                        title={`${row.label}, ${monthShort(month)}: ${v} of ${hazards.totals[i]} new alerts`}
                        className="border border-surface p-0 text-center"
                        style={{ background: cellBg, color: cellColor }}
                      >
                        {v > 0 ? (
                          <Link
                            href={`/search?q=${encodeURIComponent(row.search)}&month=${month}`}
                            className="block py-1 text-inherit no-underline hover:outline hover:outline-2 hover:outline-band-accent"
                            aria-label={`${row.label} in ${monthShort(month)}: ${v} alerts`}
                          >
                            {v}
                          </Link>
                        ) : (
                          <span className="block py-1" />
                        )}
                      </td>
                    )
                  })}
                  <td className="py-1 pl-3 pr-3 text-right text-ink-muted sm:pr-4">{fmt(row.total)}</td>
                </tr>
              )
            })}
            <tr className="border-t border-rule text-ink-muted">
              <th
                scope="row"
                className="sticky left-0 z-10 bg-surface py-1.5 pl-3 pr-3 text-left font-normal shadow-[1px_0_0_var(--rule)] sm:pl-4 sm:shadow-none"
              >
                All new alerts
              </th>
              {hazards.totals.map((v, i) => (
                <td key={hazards.months[i]} className="py-1.5 text-center">
                  {v}
                </td>
              ))}
              <td className="py-1.5 pl-3 pr-3 text-right font-medium text-ink sm:pr-4">
                {fmt(hazards.totals.reduce((a, b) => a + b, 0))}
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>
  )
}
