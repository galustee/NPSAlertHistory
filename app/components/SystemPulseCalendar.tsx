'use client'

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useMemo, useState } from 'react'
import type { DailyPulseCell, SystemPulse } from '@/lib/analytics'
import { parkPath } from '@/lib/paths'
import { formatDayKey } from '@/lib/time'

const fmt = (n: number) => n.toLocaleString('en-US')
const DOW_LABELS: [number, string][] = [
  [1, 'Mon'],
  [3, 'Wed'],
  [5, 'Fri'],
]

function shortDay(day: string): string {
  return formatDayKey(day).replace(/^\w+, /, '')
}

function monthShort(day: string): string {
  return new Date(day + 'T12:00:00Z').toLocaleDateString('en-US', { month: 'short', timeZone: 'UTC' })
}

/**
 * 365-day daily calendar pulse of new NPS alerts posted across the year,
 * paired with auto-detected multi-park shockwave days.
 */
export default function SystemPulseCalendar({ pulse }: { pulse: SystemPulse }) {
  const router = useRouter()
  const [metric, setMetric] = useState<'all' | 'severe'>('all')
  const [hovered, setHovered] = useState<DailyPulseCell | null>(null)

  const shockSet = useMemo(() => new Set(pulse.shockwaves.map((s) => s.day)), [pulse.shockwaves])

  // Place each day into a (weekCol, dowRow 0=Sun..6=Sat) grid.
  const { columns, monthHeaders, numCols } = useMemo(() => {
    if (pulse.days.length === 0) return { columns: [], monthHeaders: [], numCols: 0 }
    const startDow = new Date(pulse.days[0].day + 'T12:00:00Z').getUTCDay()
    const cells: { col: number; row: number; cell: DailyPulseCell }[] = []
    const months: { col: number; label: string }[] = []
    let lastMonth = ''

    pulse.days.forEach((cell, idx) => {
      const offset = startDow + idx
      const col = Math.floor(offset / 7)
      const row = offset % 7
      cells.push({ col, row, cell })
      const ym = cell.day.slice(0, 7)
      if (ym !== lastMonth) {
        if (months.length === 0 || col - months[months.length - 1].col >= 3) {
          months.push({ col, label: monthShort(cell.day) })
        }
        lastMonth = ym
      }
    })

    const totalCols = cells.length > 0 ? cells[cells.length - 1].col + 1 : 0
    return { columns: cells, monthHeaders: months, numCols: totalCols }
  }, [pulse.days])

  const maxVal = metric === 'all' ? Math.max(1, pulse.maxTotal) : Math.max(1, pulse.maxSevere)

  const cellColor = (v: number) => {
    if (v <= 0) return 'var(--paper-raised)'
    // Square-root scale keeps normal days distinct from extreme national shockwaves.
    const t = Math.sqrt(v / maxVal)
    const base = metric === 'all' ? 'var(--chart)' : 'var(--cat-danger)'
    const pct = Math.round(18 + t * 80)
    return `color-mix(in oklab, ${base} ${pct}%, var(--surface))`
  }

  const CELL = 13
  const GAP = 3
  const STEP = CELL + GAP
  const LEFT = 32
  const TOP = 20
  const svgW = LEFT + Math.max(1, numCols) * STEP + 4
  const svgH = TOP + 7 * STEP + 4

  return (
    <div className="space-y-4">
      <div className="border border-rule bg-surface p-4 sm:p-5">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div className="min-h-5 font-mono text-xs tabular" aria-live="polite">
            {hovered ? (
              <span className="flex flex-wrap items-center gap-x-2 text-ink">
                <strong className="font-semibold">{shortDay(hovered.day)}</strong>
                <span aria-hidden="true" className="text-ink-muted">·</span>
                <span>{fmt(hovered.total)} new</span>
                <span className="text-ink-muted">({fmt(hovered.severe)} closure/danger)</span>
                <span aria-hidden="true" className="text-ink-muted">·</span>
                <span>
                  {fmt(hovered.parks)} {hovered.parks === 1 ? 'park' : 'parks'}
                </span>
              </span>
            ) : (
              <span className="text-ink-muted">
                {fmt(pulse.totalPosted)} new alerts · {fmt(pulse.totalSevere)} closures &amp; danger
              </span>
            )}
          </div>

          <div role="group" aria-label="Pulse calendar metric" className="inline-flex shrink-0 border border-rule bg-paper text-xs">
            <button
              type="button"
              aria-pressed={metric === 'all'}
              onClick={() => setMetric('all')}
              className={`cursor-pointer px-2.5 py-1 font-medium transition-colors ${
                metric === 'all' ? 'bg-band text-band-ink' : 'text-ink-muted hover:text-ink'
              }`}
            >
              All alerts
            </button>
            <button
              type="button"
              aria-pressed={metric === 'severe'}
              onClick={() => setMetric('severe')}
              className={`cursor-pointer border-l border-rule px-2.5 py-1 font-medium transition-colors ${
                metric === 'severe' ? 'bg-band text-band-ink' : 'text-ink-muted hover:text-ink'
              }`}
            >
              Closure &amp; Danger
            </button>
          </div>
        </div>

        <div className="overflow-x-auto pb-1">
          <svg
            viewBox={`0 0 ${svgW} ${svgH}`}
            className="block h-auto w-full min-w-[680px]"
            role="img"
            aria-label={`Daily alert activity calendar from ${shortDay(pulse.startDay)} to ${shortDay(pulse.endDay)}.`}
            onMouseLeave={() => setHovered(null)}
          >
            {monthHeaders.map((m) => (
              <text key={m.col + m.label} x={LEFT + m.col * STEP} y={12} fontSize={10.5} fill="var(--ink-muted)">
                {m.label}
              </text>
            ))}
            {DOW_LABELS.map(([row, label]) => (
              <text key={row} x={0} y={TOP + row * STEP + CELL - 2} fontSize={10} fill="var(--ink-muted)">
                {label}
              </text>
            ))}

            {columns.map(({ col, row, cell }) => {
              const v = metric === 'all' ? cell.total : cell.severe
              const isShock = shockSet.has(cell.day)
              const x = LEFT + col * STEP
              const y = TOP + row * STEP
              return (
                <rect
                  key={cell.day}
                  x={x}
                  y={y}
                  width={CELL}
                  height={CELL}
                  fill={cellColor(v)}
                  stroke={isShock ? 'var(--band-accent)' : 'none'}
                  strokeWidth={isShock ? 1.5 : 0}
                  className={v > 0 ? 'cursor-pointer' : undefined}
                  onMouseEnter={() => setHovered(cell)}
                  onClick={() => {
                    if (v > 0) router.push(`/changes?from=${cell.day}&to=${cell.day}`)
                  }}
                >
                  <title>
                    {shortDay(cell.day)}: {cell.total} alerts ({cell.severe} closure/danger) across {cell.parks} parks
                  </title>
                </rect>
              )
            })}
          </svg>
        </div>

        <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 font-mono text-[0.7rem] text-ink-muted">
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block h-2.5 w-2.5 border border-band-accent bg-surface" aria-hidden="true" />
            multi-park spike
          </span>
          <span className="inline-flex items-center gap-1">
            <span>Less</span>
            {[0, 0.25, 0.55, 1].map((f) => (
              <span
                key={f}
                className="inline-block h-2.5 w-2.5"
                style={{ background: f === 0 ? 'var(--paper-raised)' : cellColor(f * maxVal) }}
              />
            ))}
            <span>More</span>
          </span>
        </div>
      </div>

      {/* Auto-detected multi-park shockwave days */}
      {pulse.shockwaves.length > 0 && (
        <div>
          <p className="mb-2 font-mono text-xs uppercase tracking-wide text-ink-muted">
            Biggest multi-park days
          </p>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {pulse.shockwaves.map((s) => (
              <div key={s.day} className="flex flex-col justify-between border border-rule bg-surface p-3.5">
                <div>
                  <div className="flex items-baseline justify-between gap-2">
                    <Link
                      href={`/changes?from=${s.day}&to=${s.day}`}
                      className="font-mono text-sm font-semibold no-underline hover:underline"
                    >
                      {shortDay(s.day)}
                    </Link>
                    <span className="font-mono text-xs text-ink-muted tabular">
                      {fmt(s.parkCount)} parks · {fmt(s.total)} alerts
                    </span>
                  </div>
                  {s.topTerms.length > 0 && (
                    <p className="mt-1.5 flex flex-wrap gap-1">
                      {s.topTerms.map((term) => (
                        <span
                          key={term}
                          className="border border-rule bg-paper px-1.5 py-0.5 font-mono text-[0.68rem] text-ink"
                        >
                          {term}
                        </span>
                      ))}
                    </p>
                  )}
                </div>
                <p className="mt-2.5 truncate text-xs text-ink-muted">
                  {s.sampleParks.map((p, i) => (
                    <span key={p.code}>
                      {i > 0 ? ', ' : ''}
                      <Link href={parkPath(p.code)} className="text-ink-muted no-underline hover:text-ink hover:underline">
                        {p.name}
                      </Link>
                    </span>
                  ))}
                  {s.parkCount > s.sampleParks.length ? ` +${s.parkCount - s.sampleParks.length}` : ''}
                </p>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}
