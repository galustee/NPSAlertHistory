'use client'

import { useRouter } from 'next/navigation'
import { useState } from 'react'
import type { MainCategory, WeeklySeries } from '@/lib/insights'
import { formatDayKey } from '@/lib/time'

const fmt = (n: number) => n.toLocaleString('en-US')
const ERA2_CUTOVER_DAY = '2026-12-13'
const STACK_ORDER: { key: MainCategory; label: string }[] = [
  { key: 'info', label: 'Info' },
  { key: 'caution', label: 'Caution' },
  { key: 'danger', label: 'Danger' },
  { key: 'closure', label: 'Closure' },
]

function addDays(day: string, days: number): string {
  const d = new Date(day + 'T12:00:00Z')
  d.setUTCDate(d.getUTCDate() + days)
  return d.toISOString().slice(0, 10)
}

function shortWeek(day: string): string {
  return formatDayKey(day).replace(/^\w+, /, '')
}

/**
 * Stacked & crosshair-synced weekly activity chart:
 * - Toggle New Alerts between Total and By Category (stacked in NPS sign colors).
 * - Hovering any week highlights both New Alerts and Edits simultaneously with a live readout bar.
 * - Shades pre-Dec-13 Era 1 polling weeks directly on the chart.
 * - Clicking any week navigates to /changes?from=<Mon>&to=<Sun>.
 */
export default function WeeklyActivityChart({ weekly }: { weekly: WeeklySeries }) {
  const router = useRouter()
  const [mode, setMode] = useState<'total' | 'category'>('category')
  const [hoverIdx, setHoverIdx] = useState<number | null>(null)

  const { weeks, posted, edits, byCategory } = weekly
  const n = weeks.length
  const totalPosted = posted.reduce((a, b) => a + b, 0)
  const totalEdits = edits.reduce((a, b) => a + b, 0)

  const maxPosted = Math.max(1, ...posted)
  const maxEdits = Math.max(1, ...edits)

  // Find index of the week containing or immediately following Era 2 cutover
  const cutoverIdx = weeks.findIndex((w) => addDays(w, 6) >= ERA2_CUTOVER_DAY)
  const showEraShade = cutoverIdx > 0

  const monthTicks = weeks
    .map((w, i) => ({ w, i }))
    .filter(({ w }, idx, arr) => idx === 0 || w.slice(0, 7) !== arr[idx - 1].w.slice(0, 7))
    .filter((_, idx, arr) => idx % 2 === 0 && idx < arr.length - 1)

  const openWeek = (i: number) => {
    const start = weeks[i]
    if (!start) return
    router.push(`/changes?from=${start}&to=${addDays(start, 6)}`)
  }

  const hoveredWeek = hoverIdx !== null ? weeks[hoverIdx] : null

  return (
    <div>
      {/* Top toolbar: readout bar + Total vs By category toggle */}
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <div className="min-h-6 text-sm tabular" aria-live="polite">
          {hoverIdx !== null && hoveredWeek ? (
            <span className="flex flex-wrap items-center gap-x-2 text-ink">
              <strong className="font-semibold">Week of {shortWeek(hoveredWeek)}</strong>
              <span aria-hidden="true" className="text-ink-muted">·</span>
              <span>{fmt(posted[hoverIdx])} new</span>
              {mode === 'category' && posted[hoverIdx] > 0 && (
                <span className="text-xs text-ink-muted">
                  ({byCategory.closure[hoverIdx]} closure, {byCategory.danger[hoverIdx]} danger,{' '}
                  {byCategory.caution[hoverIdx]} caution, {byCategory.info[hoverIdx]} info)
                </span>
              )}
              <span aria-hidden="true" className="text-ink-muted">·</span>
              <span>{fmt(edits[hoverIdx])} edits</span>
            </span>
          ) : (
            <span className="text-ink-muted">
              Hover any week to compare new alerts and edits; click a bar to inspect that week&rsquo;s changes.
            </span>
          )}
        </div>

        <div role="group" aria-label="New alerts display mode" className="inline-flex shrink-0 border border-rule bg-surface text-xs">
          <button
            type="button"
            aria-pressed={mode === 'category'}
            onClick={() => setMode('category')}
            className={`cursor-pointer px-2.5 py-1.5 font-medium transition-colors ${
              mode === 'category' ? 'bg-band text-band-ink' : 'text-ink-muted hover:text-ink'
            }`}
          >
            By category
          </button>
          <button
            type="button"
            aria-pressed={mode === 'total'}
            onClick={() => setMode('total')}
            className={`cursor-pointer border-l border-rule px-2.5 py-1.5 font-medium transition-colors ${
              mode === 'total' ? 'bg-band text-band-ink' : 'text-ink-muted hover:text-ink'
            }`}
          >
            Total
          </button>
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2" onMouseLeave={() => setHoverIdx(null)}>
        {/* New alerts chart */}
        <figure className="border border-rule bg-surface p-4">
          <figcaption className="mb-2 flex items-baseline justify-between text-sm">
            <span className="font-semibold">New alerts</span>
            <span className="tabular text-ink-muted">{fmt(totalPosted)} total</span>
          </figcaption>
          <ChartSvg
            weeks={weeks}
            monthTicks={monthTicks}
            max={maxPosted}
            cutoverIdx={showEraShade ? cutoverIdx : -1}
            hoverIdx={hoverIdx}
            onHover={setHoverIdx}
            onSelect={openWeek}
            ariaLabel={`New alerts per week: ${fmt(totalPosted)} over ${n} weeks.`}
            renderBars={(slot, barW, y, baseline) =>
              weeks.map((w, i) => {
                const isHov = hoverIdx === i
                if (mode === 'total') {
                  const v = posted[i]
                  return (
                    <g key={w}>
                      {v > 0 && (
                        <rect
                          x={i * slot + 1}
                          y={y(v)}
                          width={barW}
                          height={baseline - y(v)}
                          fill="var(--band)"
                          fillOpacity={hoverIdx !== null && !isHov ? 0.45 : 1}
                        />
                      )}
                    </g>
                  )
                }
                let acc = 0
                return (
                  <g key={w} opacity={hoverIdx !== null && !isHov ? 0.45 : 1}>
                    {STACK_ORDER.map(({ key }) => {
                      const val = byCategory[key][i] ?? 0
                      if (val === 0) return null
                      const yBottom = y(acc)
                      acc += val
                      const yTop = y(acc)
                      return (
                        <rect
                          key={key}
                          x={i * slot + 1}
                          y={yTop}
                          width={barW}
                          height={Math.max(0.8, yBottom - yTop)}
                          fill={`var(--cat-${key})`}
                        />
                      )
                    })}
                  </g>
                )
              })
            }
          />
          {mode === 'category' && (
            <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-[0.7rem] text-ink-muted" aria-hidden="true">
              {([...STACK_ORDER].reverse()).map(({ key, label }) => (
                <span key={key} className="inline-flex items-center gap-1">
                  <span className="h-2 w-2" style={{ background: `var(--cat-${key})` }} />
                  {label}
                </span>
              ))}
            </div>
          )}
        </figure>

        {/* Edits captured chart */}
        <figure className="border border-rule bg-surface p-4">
          <figcaption className="mb-2 flex items-baseline justify-between text-sm">
            <span className="font-semibold">Edits captured</span>
            <span className="tabular text-ink-muted">{fmt(totalEdits)} total</span>
          </figcaption>
          <ChartSvg
            weeks={weeks}
            monthTicks={monthTicks}
            max={maxEdits}
            cutoverIdx={showEraShade ? cutoverIdx : -1}
            hoverIdx={hoverIdx}
            onHover={setHoverIdx}
            onSelect={openWeek}
            ariaLabel={`Edits captured per week: ${fmt(totalEdits)} over ${n} weeks.`}
            renderBars={(slot, barW, y, baseline) =>
              weeks.map((w, i) => {
                const v = edits[i]
                const isHov = hoverIdx === i
                return (
                  <g key={w}>
                    {v > 0 && (
                      <rect
                        x={i * slot + 1}
                        y={y(v)}
                        width={barW}
                        height={baseline - y(v)}
                        fill="var(--band-accent)"
                        fillOpacity={hoverIdx !== null && !isHov ? 0.45 : 1}
                      />
                    )}
                  </g>
                )
              })
            }
          />
          {showEraShade && (
            <p className="mt-2 text-[0.7rem] text-ink-muted">
              Shaded area: sparse polling before Dec 13, 2026 (15-min polling starts at dashed line).
            </p>
          )}
        </figure>
      </div>
    </div>
  )
}

function ChartSvg({
  weeks,
  monthTicks,
  max,
  cutoverIdx,
  hoverIdx,
  onHover,
  onSelect,
  ariaLabel,
  renderBars,
}: {
  weeks: string[]
  monthTicks: { w: string; i: number }[]
  max: number
  cutoverIdx: number
  hoverIdx: number | null
  onHover: (i: number | null) => void
  onSelect: (i: number) => void
  ariaLabel: string
  renderBars: (slot: number, barW: number, y: (v: number) => number, baseline: number) => React.ReactNode
}) {
  const W = 600
  const H = 132
  const top = 20
  const bottom = 24
  const baseline = H - bottom
  const n = Math.max(weeks.length, 1)
  const slot = W / n
  const barW = Math.max(1.5, slot - 2)
  const y = (v: number) => baseline - ((baseline - top) * v) / Math.max(max, 1)

  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="block h-auto w-full" role="img" aria-label={ariaLabel}>
      {/* Era 1 sparse-polling shade */}
      {cutoverIdx > 0 && (
        <>
          <rect x={0} y={top} width={cutoverIdx * slot} height={baseline - top} fill="var(--paper-raised)" fillOpacity={0.65} />
          <line
            x1={cutoverIdx * slot}
            x2={cutoverIdx * slot}
            y1={top - 4}
            y2={baseline}
            stroke="var(--ink-muted)"
            strokeWidth={1}
            strokeDasharray="3 3"
          />
        </>
      )}

      {/* Horizontal gridlines */}
      <line x1={0} x2={W} y1={baseline} y2={baseline} stroke="var(--rule-strong)" strokeWidth={1} />
      <text x={0} y={14} fontSize={13} fill="var(--ink-muted)">
        {fmt(max)}
      </text>
      <line x1={30} x2={W} y1={top} y2={top} stroke="var(--rule)" strokeWidth={1} strokeDasharray="2 3" />

      {/* Synced hover crosshair highlight */}
      {hoverIdx !== null && (
        <rect x={hoverIdx * slot} y={top} width={slot} height={baseline - top} fill="var(--band-accent)" fillOpacity={0.16} />
      )}

      {/* Data bars */}
      {renderBars(slot, barW, y, baseline)}

      {/* Interactive hit columns */}
      {weeks.map((w, i) => (
        <rect
          key={w}
          x={i * slot}
          y={top}
          width={slot}
          height={baseline - top}
          fill="transparent"
          className="cursor-pointer"
          onMouseEnter={() => onHover(i)}
          onClick={() => onSelect(i)}
        >
          <title>Week of {shortWeek(w)} — click to view changes</title>
        </rect>
      ))}

      {/* X-axis month labels */}
      {monthTicks.map(({ w, i }) => (
        <text key={w} x={i * slot} y={H - 5} fontSize={13} fill="var(--ink-muted)">
          {new Date(w + 'T12:00:00Z').toLocaleDateString('en-US', { month: 'short', timeZone: 'UTC' })}
        </text>
      ))}
    </svg>
  )
}
