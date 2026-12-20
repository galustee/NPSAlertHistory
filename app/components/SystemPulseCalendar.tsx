'use client'

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useMemo, useState } from 'react'
import type { DailyPulseCell, SystemPulse } from '@/lib/analytics'
import type { DailyCoverage } from '@/lib/coverage'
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
 * Daily calendar pulse of new NPS alerts posted across the archive,
 * paired with a numeric legend, daily polling coverage strip (so sampling
 * drops are immediately visible), and auto-detected multi-park spike days.
 */
export default function SystemPulseCalendar({
  pulse,
  coverage = [],
}: {
  pulse: SystemPulse
  coverage?: DailyCoverage[]
}) {
  const router = useRouter()
  const [metric, setMetric] = useState<'all' | 'severe'>('all')
  const [hovered, setHovered] = useState<DailyPulseCell | null>(null)

  const shockSet = useMemo(() => new Set(pulse.shockwaves.map((s) => s.day)), [pulse.shockwaves])
  const covByDay = useMemo(() => new Map(coverage.map((c) => [c.day, c])), [coverage])
  const maxPolls = useMemo(() => Math.max(1, ...coverage.map((c) => c.ok)), [coverage])

  const { columns, monthHeaders, numCols, weeklyCov } = useMemo(() => {
    if (pulse.days.length === 0) return { columns: [], monthHeaders: [], numCols: 0, weeklyCov: [] }
    const startDow = new Date(pulse.days[0].day + 'T12:00:00Z').getUTCDay()
    const cells: { col: number; row: number; cell: DailyPulseCell }[] = []
    const months: { col: number; label: string }[] = []
    const weekBuckets = new Map<number, { sum: number; days: number; era: DailyCoverage['era'] }>()
    let lastMonth = ''

    pulse.days.forEach((cell, idx) => {
      const offset = startDow + idx
      const col = Math.floor(offset / 7)
      const row = offset % 7
      cells.push({ col, row, cell })

      const c = covByDay.get(cell.day)
      if (c) {
        const wb = weekBuckets.get(col) ?? { sum: 0, days: 0, era: c.era }
        if (c.era === 'github' || c.era === 'era2') {
          wb.sum += c.ok
          wb.days++
          wb.era = c.era
        }
        weekBuckets.set(col, wb)
      }

      const ym = cell.day.slice(0, 7)
      if (ym !== lastMonth) {
        if (months.length === 0 || col - months[months.length - 1].col >= 3) {
          months.push({ col, label: monthShort(cell.day) })
        }
        lastMonth = ym
      }
    })

    const totalCols = cells.length > 0 ? cells[cells.length - 1].col + 1 : 0
    const wCov = Array.from({ length: totalCols }, (_, col) => {
      const wb = weekBuckets.get(col)
      if (!wb || wb.days === 0) return { col, mean: 0, era: wb?.era ?? ('inferred' as const) }
      return { col, mean: wb.sum / wb.days, era: wb.era }
    })

    return { columns: cells, monthHeaders: months, numCols: totalCols, weeklyCov: wCov }
  }, [pulse.days, covByDay])

  const maxVal = metric === 'all' ? Math.max(1, pulse.maxTotal) : Math.max(1, pulse.maxSevere)
  const legendValues = [...new Set([0, Math.round(maxVal * 0.25), Math.round(maxVal * 0.55), maxVal])]

  const cellColor = (v: number) => {
    if (v <= 0) return 'var(--paper-raised)'
    // Square-root scale keeps normal days distinct from extreme national shockwaves.
    const t = Math.sqrt(v / maxVal)
    const base = metric === 'all' ? 'var(--chart)' : 'var(--viz-up)'
    const pct = Math.round(18 + t * 80)
    return `color-mix(in oklab, ${base} ${pct}%, var(--surface))`
  }

  const CELL = 13
  const GAP = 3
  const STEP = CELL + GAP
  const LEFT = 34
  const TOP = 20
  const GRID_H = 7 * STEP
  const COV_TOP = TOP + GRID_H + 14
  const COV_H = 22
  const svgW = LEFT + Math.max(1, numCols) * STEP + 4
  const svgH = coverage.length > 0 ? COV_TOP + COV_H + 16 : TOP + GRID_H + 4

  const hoveredCov = hovered ? covByDay.get(hovered.day) : undefined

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
                <span className="text-ink-muted">({fmt(hovered.severe)} severe)</span>
                <span aria-hidden="true" className="text-ink-muted">·</span>
                <span>
                  {fmt(hovered.parks)} {hovered.parks === 1 ? 'park' : 'parks'}
                </span>
                {hoveredCov && (hoveredCov.era === 'github' || hoveredCov.era === 'era2') && (
                  <>
                    <span aria-hidden="true" className="text-ink-muted">·</span>
                    <span className="text-ink-muted">{hoveredCov.ok} polls</span>
                  </>
                )}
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
            aria-label={`Daily alert activity calendar from ${shortDay(pulse.startDay)} to ${shortDay(pulse.endDay)}, paired with weekly polling frequency.`}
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
              const c = covByDay.get(cell.day)
              const pollNote =
                c && c.era === 'era2'
                  ? ` · ${c.ok} polls (15-min Era 2)`
                  : c && c.era === 'github'
                    ? ` · ${c.ok} polls`
                    : c?.era === 'inferred'
                      ? ' · before Mar 5 log'
                      : c?.era === 'unlogged'
                        ? ' · no polling log'
                        : ''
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
                    {shortDay(cell.day)}: {cell.total} alerts ({cell.severe} closure/danger) across {cell.parks} parks{pollNote}
                  </title>
                </rect>
              )
            })}

            {/* Aligned weekly polling-density track */}
            {coverage.length > 0 && (
              <g>
                <text x={0} y={COV_TOP + COV_H - 4} fontSize={9.5} fill="var(--ink-muted)">
                  Polls
                </text>
                <line
                  x1={LEFT}
                  x2={svgW - 4}
                  y1={COV_TOP + COV_H}
                  y2={COV_TOP + COV_H}
                  stroke="var(--rule)"
                  strokeDasharray="2 3"
                  strokeWidth={1}
                />
                {weeklyCov.map((w) => {
                  const x = LEFT + w.col * STEP
                  if (w.mean <= 0) {
                    return (
                      <rect
                        key={w.col}
                        x={x}
                        y={COV_TOP}
                        width={CELL}
                        height={COV_H}
                        fill="transparent"
                      >
                        <title>{w.era === 'inferred' ? 'Before Mar 5 polling log' : 'No polling log'}</title>
                      </rect>
                    )
                  }
                  const h = (w.mean / maxPolls) * COV_H
                  return (
                    <rect
                      key={w.col}
                      x={x}
                      y={COV_TOP + COV_H - h}
                      width={CELL}
                      height={h}
                      fill={w.era === 'era2' ? 'var(--band-accent)' : 'var(--viz-neutral)'}
                      fillOpacity={w.era === 'era2' ? 0.85 : 0.6}
                    >
                      <title>
                        ~{Math.round(w.mean)} polls/day{w.era === 'era2' ? ' (15-min Era 2)' : ''}
                      </title>
                    </rect>
                  )
                })}
                <text x={LEFT} y={COV_TOP + COV_H + 12} fontSize={9} fill="var(--ink-muted)">
                  Average polls/day by week (gaps = no log) · Darker = more alerts
                </text>
              </g>
            )}
          </svg>
        </div>

        {/* Explicit numeric swatch legend */}
        <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 font-mono text-[0.7rem] text-ink-muted">
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block h-2.5 w-2.5 border border-band-accent bg-surface" aria-hidden="true" />
            multi-park spike
          </span>
          <span className="inline-flex flex-wrap items-center gap-2">
            {legendValues.map((v) => (
              <span key={v} className="inline-flex items-center gap-1">
                <span
                  className="inline-block h-2.5 w-2.5 border border-rule/50"
                  style={{ background: v === 0 ? 'var(--paper-raised)' : cellColor(v) }}
                />
                <span className="tabular">{v}</span>
              </span>
            ))}
            <span>{metric === 'all' ? 'alerts/day' : 'severe/day'}</span>
          </span>
        </div>
      </div>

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
