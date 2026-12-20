'use client'

import { useMemo, useState } from 'react'
import type { ActiveStockDay, ActiveStockSeries } from '@/lib/data-science'
import type { DailyCoverage } from '@/lib/coverage'
import type { ShockwaveEvent } from '@/lib/analytics'
import { formatDayKey } from '@/lib/time'

const fmt = (n: number) => n.toLocaleString('en-US')

const W = 820
const PAD_L = 46
const PAD_R = 16
const PLOT_W = W - PAD_L - PAD_R

// Vertical band layout: stock stacked area -> posted flow -> polling coverage ribbon.
const STOCK_TOP = 24
const STOCK_H = 148
const FLOW_TOP = STOCK_TOP + STOCK_H + 22
const FLOW_H = 44
const COV_TOP = FLOW_TOP + FLOW_H + 20
const COV_H = 26
const H = COV_TOP + COV_H + 26

const STACK_KEYS = ['info', 'caution', 'danger', 'closure'] as const
const STACK_LABELS: Record<(typeof STACK_KEYS)[number], string> = {
  info: 'Info',
  caution: 'Caution',
  danger: 'Danger',
  closure: 'Closure',
}

function monthShort(day: string): string {
  return new Date(day + 'T12:00:00Z').toLocaleDateString('en-US', { month: 'short', timeZone: 'UTC' })
}

/**
 * Three tightly aligned time-series tracks sharing one X-axis:
 * 1. Concurrent active alerts stacked by category (resilient to short polling drops)
 * 2. Daily new alerts posted
 * 3. Daily collector polling coverage (exposes Era 1 sampling density changes)
 */
export default function ActiveStockChart({
  stock,
  coverage,
  shockwaves = [],
}: {
  stock: ActiveStockSeries
  coverage: DailyCoverage[]
  shockwaves?: ShockwaveEvent[]
}) {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null)
  const [showFlow, setShowFlow] = useState(true)

  const n = stock.days.length
  const covByDay = useMemo(() => new Map(coverage.map((c) => [c.day, c])), [coverage])
  const maxStock = Math.max(1, stock.maxStock)
  const maxPosted = Math.max(1, stock.maxPosted)
  const maxPolls = useMemo(() => Math.max(1, ...coverage.map((c) => c.ok)), [coverage])

  const xAt = (i: number) => PAD_L + (n <= 1 ? PLOT_W / 2 : (i / (n - 1)) * PLOT_W)
  const stockY = (v: number) => STOCK_TOP + STOCK_H - (v / maxStock) * STOCK_H

  const monthTicks = useMemo(() => {
    const out: { idx: number; label: string }[] = []
    let last = ''
    stock.days.forEach((d, i) => {
      const ym = d.day.slice(0, 7)
      if (ym !== last) {
        out.push({ idx: i, label: monthShort(d.day) })
        last = ym
      }
    })
    return out
  }, [stock.days])

  const areaPaths = useMemo(() => {
    if (n === 0) return []
    const cumPrev = new Array<number>(n).fill(0)
    return STACK_KEYS.map((key) => {
      const cumNext = stock.days.map((d, i) => cumPrev[i] + d[key])
      const upper = cumNext.map((v, i) => `${i === 0 ? 'M' : 'L'}${xAt(i).toFixed(1)},${stockY(v).toFixed(1)}`)
      const lower = [...cumPrev]
        .reverse()
        .map((v, ri) => {
          const i = n - 1 - ri
          return `L${xAt(i).toFixed(1)},${stockY(v).toFixed(1)}`
        })
      const dPath = `${upper.join(' ')} ${lower.join(' ')} Z`
      for (let i = 0; i < n; i++) cumPrev[i] = cumNext[i]
      return { key, d: dPath }
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stock.days, n, maxStock])

  const yTicks = useMemo(() => {
    const rawStep = maxStock / 3
    const mag = Math.pow(10, Math.floor(Math.log10(Math.max(1, rawStep))))
    const step = Math.max(1, Math.ceil(rawStep / mag) * mag)
    const ticks: number[] = [0]
    for (let v = step; v < maxStock; v += step) ticks.push(v)
    ticks.push(maxStock)
    return [...new Set(ticks)]
  }, [maxStock])

  const shockMarkers = useMemo(() => {
    const idxByDay = new Map(stock.days.map((d, i) => [d.day, i]))
    return shockwaves
      .slice(0, 3)
      .map((s) => ({ ...s, idx: idxByDay.get(s.day) }))
      .filter((s): s is ShockwaveEvent & { idx: number } => s.idx !== undefined)
  }, [shockwaves, stock.days])

  const hoveredDay: ActiveStockDay | null = hoverIdx !== null ? stock.days[hoverIdx] ?? null : null
  const hoveredCov = hoveredDay ? covByDay.get(hoveredDay.day) : undefined
  const barW = Math.max(1.2, PLOT_W / Math.max(1, n) - 0.3)

  return (
    <div className="border border-rule bg-surface p-4 sm:p-5">
      <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
        <div className="min-h-5 font-mono text-xs tabular" aria-live="polite">
          {hoveredDay ? (
            <span className="flex flex-wrap items-center gap-x-2 text-ink">
              <strong className="font-semibold">{formatDayKey(hoveredDay.day).replace(/^\w+, /, '')}</strong>
              <span aria-hidden="true" className="text-ink-muted">·</span>
              <span>{fmt(hoveredDay.total)} live</span>
              <span className="text-ink-muted">
                ({hoveredDay.closure}C / {hoveredDay.danger}D / {hoveredDay.caution}W / {hoveredDay.info}I)
              </span>
              <span aria-hidden="true" className="text-ink-muted">·</span>
              <span>{hoveredDay.posted} posted</span>
              {hoveredCov && (hoveredCov.era === 'github' || hoveredCov.era === 'era2') && (
                <>
                  <span aria-hidden="true" className="text-ink-muted">·</span>
                  <span className="text-ink-muted">{hoveredCov.ok} polls</span>
                </>
              )}
            </span>
          ) : (
            <span className="text-ink-muted">
              Peak {fmt(stock.maxStock)} concurrent live · {fmt(stock.preRecordCount)} pre-Jan-2 ·{' '}
              {stock.exactRemovalCount > 0
                ? `${fmt(stock.exactRemovalCount)} exact removals`
                : `${fmt(stock.unrecordedEndCount)} Era-1 unrecorded ends`}
            </span>
          )}
        </div>

        <label className="inline-flex cursor-pointer items-center gap-1.5 font-mono text-[0.7rem] text-ink-muted">
          <input
            type="checkbox"
            checked={showFlow}
            onChange={(e) => setShowFlow(e.target.checked)}
            className="accent-[var(--band)]"
          />
          Show daily new alerts
        </label>
      </div>

      <div className="overflow-x-auto">
        <svg
          viewBox={`0 0 ${W} ${showFlow ? H : H - FLOW_H - 22}`}
          className="block h-auto w-full min-w-[640px]"
          role="img"
          aria-label={`Stacked area chart of daily concurrent live NPS alerts from ${stock.startDay} to ${stock.endDay}, peaking at ${stock.maxStock}, paired with daily collector polling density.`}
          onMouseLeave={() => setHoverIdx(null)}
        >
          {/* Y gridlines for stacked stock */}
          {yTicks.map((v) => {
            const y = stockY(v)
            return (
              <g key={v}>
                <line
                  x1={PAD_L}
                  x2={W - PAD_R}
                  y1={y}
                  y2={y}
                  stroke={v === 0 ? 'var(--rule-strong)' : 'var(--rule)'}
                  strokeWidth={v === 0 ? 1 : 0.8}
                  strokeOpacity={v === 0 ? 1 : 0.55}
                />
                <text x={PAD_L - 7} y={y + 3.5} textAnchor="end" fontSize={10} fill="var(--ink-muted)">
                  {v}
                </text>
              </g>
            )
          })}

          <text x={PAD_L} y={STOCK_TOP - 8} fontSize={9.5} fontWeight={600} fill="var(--ink-muted)">
            CONCURRENT LIVE ALERTS
          </text>

          {/* Stacked category areas */}
          {areaPaths.map(({ key, d }) => (
            <path key={key} d={d} fill={`var(--cat-${key})`} fillOpacity={0.88} />
          ))}

          {/* Top multi-park shockwave leader ticks */}
          {shockMarkers.map((s) => {
            const x = xAt(s.idx)
            return (
              <line
                key={s.day}
                x1={x}
                x2={x}
                y1={STOCK_TOP}
                y2={STOCK_TOP + STOCK_H}
                stroke="var(--band-accent)"
                strokeWidth={1}
                strokeDasharray="2 3"
                strokeOpacity={0.75}
              />
            )
          })}

          {/* Track 2: Daily new alerts posted */}
          {showFlow && (
            <g>
              <text x={PAD_L} y={FLOW_TOP - 6} fontSize={9.5} fontWeight={600} fill="var(--ink-muted)">
                NEW ALERTS POSTED / DAY
              </text>
              <line x1={PAD_L} x2={W - PAD_R} y1={FLOW_TOP + FLOW_H} y2={FLOW_TOP + FLOW_H} stroke="var(--rule-strong)" strokeWidth={1} />
              <text x={PAD_L - 7} y={FLOW_TOP + 6} textAnchor="end" fontSize={9.5} fill="var(--ink-muted)">
                {maxPosted}
              </text>
              {stock.days.map((d, i) => {
                if (d.posted <= 0) return null
                const h = (d.posted / maxPosted) * FLOW_H
                return (
                  <rect
                    key={d.day}
                    x={xAt(i) - barW / 2}
                    y={FLOW_TOP + FLOW_H - h}
                    width={barW}
                    height={h}
                    fill="var(--chart)"
                    fillOpacity={0.78}
                  />
                )
              })}
            </g>
          )}

          {/* Track 3: Collector polling coverage honesty ribbon */}
          {(() => {
            const covYTop = showFlow ? COV_TOP : FLOW_TOP
            return (
              <g>
                <text x={PAD_L} y={covYTop - 6} fontSize={9.5} fontWeight={600} fill="var(--ink-muted)">
                  COLLECTOR POLLS / DAY (SAMPLING DENSITY)
                </text>
                <line x1={PAD_L} x2={W - PAD_R} y1={covYTop + COV_H} y2={covYTop + COV_H} stroke="var(--rule-strong)" strokeWidth={1} />
                <text x={PAD_L - 7} y={covYTop + 6} textAnchor="end" fontSize={9.5} fill="var(--ink-muted)">
                  {maxPolls}
                </text>
                {stock.days.map((d, i) => {
                  const c = covByDay.get(d.day)
                  if (!c || c.ok <= 0) {
                    return (
                      <rect
                        key={d.day}
                        x={xAt(i) - barW / 2}
                        y={covYTop + COV_H - 3}
                        width={barW}
                        height={3}
                        fill="var(--rule)"
                        fillOpacity={0.7}
                      />
                    )
                  }
                  const h = (c.ok / maxPolls) * COV_H
                  return (
                    <rect
                      key={d.day}
                      x={xAt(i) - barW / 2}
                      y={covYTop + COV_H - h}
                      width={barW}
                      height={h}
                      fill={c.era === 'era2' ? 'var(--band-accent)' : 'var(--viz-neutral)'}
                      fillOpacity={0.75}
                    />
                  )
                })}

                {/* Shared month axis labels */}
                {monthTicks.map((t) => (
                  <text key={t.idx} x={xAt(t.idx)} y={covYTop + COV_H + 15} fontSize={10} fill="var(--ink-muted)">
                    {t.label}
                  </text>
                ))}
              </g>
            )
          })()}

          {/* Interactive vertical hover cursor */}
          {hoverIdx !== null && (
            <line
              x1={xAt(hoverIdx)}
              x2={xAt(hoverIdx)}
              y1={STOCK_TOP}
              y2={(showFlow ? COV_TOP : FLOW_TOP) + COV_H}
              stroke="var(--ink)"
              strokeWidth={1}
              strokeOpacity={0.55}
              pointerEvents="none"
            />
          )}

          {/* Full-width invisible hover hit strips */}
          {stock.days.map((d, i) => (
            <rect
              key={`hit-${d.day}`}
              x={xAt(i) - PLOT_W / Math.max(1, n * 2)}
              y={STOCK_TOP}
              width={Math.max(4, PLOT_W / Math.max(1, n))}
              height={(showFlow ? COV_TOP : FLOW_TOP) + COV_H - STOCK_TOP}
              fill="transparent"
              onMouseEnter={() => setHoverIdx(i)}
            />
          ))}
        </svg>
      </div>

      <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 font-mono text-[0.7rem] text-ink-muted">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
          {[...STACK_KEYS].reverse().map((k) => (
            <span key={k} className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 shrink-0" style={{ background: `var(--cat-${k})` }} aria-hidden="true" />
              {STACK_LABELS[k]}
            </span>
          ))}
        </div>
        <span>Era-1 inactive alerts without removal timestamps end at last observed sighting (lower bound).</span>
      </div>
    </div>
  )
}
