'use client'

import { useMemo, useState } from 'react'
import type { SurvivalSummary } from '@/lib/data-science'
import type { MainCategory } from '@/lib/analytics'

const W = 760
const H = 310
const PAD = { top: 20, right: 118, bottom: 42, left: 52 }
const INNER_W = W - PAD.left - PAD.right
const INNER_H = H - PAD.top - PAD.bottom

const LABELS: Record<MainCategory, string> = {
  closure: 'Closure',
  danger: 'Danger',
  caution: 'Caution',
  info: 'Info',
}

const LOG_TICKS = [1, 3, 7, 14, 30, 90, 180, 365]

function fmtDay(d: number): string {
  if (d >= 365) return '1y'
  if (d < 1) return '<1d'
  return `${d}d`
}

/**
 * Kaplan–Meier step survival curves showing how long alerts remain live after
 * posting, stratified by category with 95% Greenwood confidence bands and
 * explicit left/right censoring disclosure.
 */
export default function SurvivalCurveChart({ summary }: { summary: SurvivalSummary }) {
  const [hidden, setHidden] = useState<Set<MainCategory>>(new Set())
  const [showCI, setShowCI] = useState(true)
  const [hoverCat, setHoverCat] = useState<MainCategory | null>(null)

  const maxDay = Math.max(30, summary.maxDay)
  const minLog = Math.log10(0.5)
  const maxLog = Math.log10(maxDay * 1.05)

  const xPos = (day: number) => {
    const ld = Math.log10(Math.max(0.5, day))
    const f = (ld - minLog) / Math.max(0.1, maxLog - minLog)
    return PAD.left + Math.min(1, Math.max(0, f)) * INNER_W
  }
  const yPos = (s: number) => PAD.top + (1 - Math.min(1, Math.max(0, s))) * INNER_H

  const xTicks = useMemo(() => LOG_TICKS.filter((t) => t <= maxDay * 1.05), [maxDay])
  const yTicks = [0, 0.25, 0.5, 0.75, 1]

  const toggleCat = (cat: MainCategory) => {
    setHidden((prev) => {
      const next = new Set(prev)
      if (next.has(cat)) next.delete(cat)
      else next.add(cat)
      return next
    })
  }

  // Build step-function polyline and CI band polygon.
  const buildPaths = (pts: SurvivalSummary['curves'][number]['points']) => {
    if (pts.length === 0) return { line: '', band: '', endX: PAD.left, endY: yPos(1) }
    let line = `M${xPos(0.5).toFixed(1)},${yPos(1).toFixed(1)}`
    const upper: string[] = [`M${xPos(0.5).toFixed(1)},${yPos(1).toFixed(1)}`]
    const lower: string[] = [`L${xPos(0.5).toFixed(1)},${yPos(1).toFixed(1)}`]
    let prevS = 1
    let prevLow = 1
    let prevHigh = 1

    for (let i = 1; i < pts.length; i++) {
      const p = pts[i]
      const x = xPos(p.day).toFixed(1)
      line += ` H${x} V${yPos(p.survival).toFixed(1)}`
      upper.push(`L${x},${yPos(prevHigh).toFixed(1)}`, `L${x},${yPos(p.ciHigh).toFixed(1)}`)
      lower.unshift(`L${x},${yPos(p.ciLow).toFixed(1)}`, `L${x},${yPos(prevLow).toFixed(1)}`)
      prevS = p.survival
      prevLow = p.ciLow
      prevHigh = p.ciHigh
    }
    const lastDay = pts[pts.length - 1].day
    return {
      line,
      band: `${upper.join(' ')} ${lower.join(' ')} Z`,
      endX: xPos(lastDay),
      endY: yPos(prevS),
    }
  }

  // Compute collision-free right-gutter label Y positions.
  const visibleCurves = useMemo(() => {
    const active = summary.curves
      .filter((c) => !hidden.has(c.category) && c.points.length > 0)
      .map((c) => {
        const paths = buildPaths(c.points)
        const finalPct = Math.round(c.points[c.points.length - 1].survival * 100)
        return { c, ...paths, finalPct, labelY: paths.endY }
      })
      .sort((a, b) => a.endY - b.endY)

    const MIN_GAP = 15
    for (let i = 1; i < active.length; i++) {
      if (active[i].labelY - active[i - 1].labelY < MIN_GAP) {
        active[i].labelY = active[i - 1].labelY + MIN_GAP
      }
    }
    const maxY = PAD.top + INNER_H
    if (active.length > 0 && active[active.length - 1].labelY > maxY) {
      const shift = active[active.length - 1].labelY - maxY
      for (const a of active) a.labelY -= shift
      for (let i = 1; i < active.length; i++) {
        if (active[i].labelY < active[i - 1].labelY + MIN_GAP) {
          active[i].labelY = active[i - 1].labelY + MIN_GAP
        }
      }
    }
    return active
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [summary.curves, hidden, maxDay])

  if (summary.totalObserved === 0) {
    return (
      <div className="border border-rule bg-surface p-5 text-sm text-ink-muted">
        Not enough post-Jan-2 alerts to estimate survival curves yet.
      </div>
    )
  }

  const labelX = W - PAD.right + 10

  return (
    <div className="border border-rule bg-surface p-4 sm:p-5">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5 text-xs">
          {summary.curves.map((c) => {
            const isHidden = hidden.has(c.category)
            return (
              <button
                key={c.category}
                type="button"
                aria-pressed={!isHidden}
                disabled={c.n === 0}
                onClick={() => toggleCat(c.category)}
                onMouseEnter={() => setHoverCat(c.category)}
                onMouseLeave={() => setHoverCat(null)}
                className={`inline-flex cursor-pointer items-center gap-1.5 border px-2 py-0.5 font-mono transition-opacity ${
                  isHidden || c.n === 0
                    ? 'border-rule bg-paper opacity-45'
                    : 'border-rule-strong/50 bg-paper hover:border-rule-strong'
                }`}
              >
                <span className="h-2.5 w-2.5 shrink-0" style={{ background: `var(--cat-${c.category})` }} aria-hidden="true" />
                <span className="font-sans font-medium text-ink">{LABELS[c.category]}</span>
                <span className="text-[0.68rem] text-ink-muted tabular">
                  med {c.medianDays !== null ? fmtDay(c.medianDays) : '—'}
                </span>
              </button>
            )
          })}
        </div>

        <label className="inline-flex cursor-pointer items-center gap-1.5 font-mono text-[0.7rem] text-ink-muted">
          <input
            type="checkbox"
            checked={showCI}
            onChange={(e) => setShowCI(e.target.checked)}
            className="accent-[var(--band)]"
          />
          95% CI
        </label>
      </div>

      <svg
        viewBox={`0 0 ${W} ${H}`}
        className="block h-auto w-full"
        role="img"
        aria-label="Kaplan-Meier survival curves showing percentage of NPS alerts still posted by days elapsed since posting, stratified by category."
      >
        {/* Horizontal gridlines + 50% median reference */}
        {yTicks.map((t) => {
          const y = yPos(t)
          return (
            <g key={t}>
              <line
                x1={PAD.left}
                x2={W - PAD.right}
                y1={y}
                y2={y}
                stroke={t === 0.5 ? 'var(--ink-muted)' : 'var(--rule)'}
                strokeWidth={t === 0.5 ? 1 : 0.8}
                strokeDasharray={t === 0.5 ? '4 4' : undefined}
                strokeOpacity={t === 0.5 ? 0.75 : 0.5}
              />
              <text x={PAD.left - 8} y={y + 3.5} textAnchor="end" fontSize={10.5} fill="var(--ink-muted)">
                {Math.round(t * 100)}%
              </text>
            </g>
          )
        })}

        {/* Log-spaced day ticks */}
        {xTicks.map((t) => {
          const x = xPos(t)
          return (
            <g key={t}>
              <line x1={x} x2={x} y1={PAD.top} y2={H - PAD.bottom} stroke="var(--rule)" strokeWidth={0.8} strokeOpacity={0.35} />
              <text x={x} y={H - PAD.bottom + 16} textAnchor="middle" fontSize={10.5} fill="var(--ink-muted)">
                {fmtDay(t)}
              </text>
            </g>
          )
        })}

        {/* Axes */}
        <line x1={PAD.left} x2={W - PAD.right} y1={H - PAD.bottom} y2={H - PAD.bottom} stroke="var(--rule-strong)" strokeWidth={1} />
        <line x1={PAD.left} x2={PAD.left} y1={PAD.top} y2={H - PAD.bottom} stroke="var(--rule-strong)" strokeWidth={1} />

        <text x={PAD.left + INNER_W / 2} y={H - 8} textAnchor="middle" fontSize={10.5} fill="var(--ink-muted)">
          Days since posted (log scale)
        </text>
        <text
          transform={`translate(15 ${PAD.top + INNER_H / 2}) rotate(-90)`}
          textAnchor="middle"
          fontSize={10.5}
          fill="var(--ink-muted)"
        >
          % still active
        </text>

        {/* Curves + optional 95% confidence bands + right-gutter direct labels */}
        {visibleCurves.map(({ c, line, band, endX, endY, finalPct, labelY }) => {
          const dimmed = hoverCat !== null && hoverCat !== c.category
          const color = `var(--cat-${c.category})`
          return (
            <g key={c.category} opacity={dimmed ? 0.22 : 1} className="transition-opacity">
              {showCI && <path d={band} fill={color} fillOpacity={0.11} />}
              <path d={line} fill="none" stroke={color} strokeWidth={2.1} />
              <circle cx={endX} cy={endY} r={2.5} fill={color} />
              <line
                x1={endX}
                y1={endY}
                x2={labelX - 4}
                y2={labelY}
                stroke={color}
                strokeWidth={0.8}
                strokeOpacity={0.45}
                strokeDasharray="2 2"
              />
              <text
                x={labelX}
                y={labelY + 3.5}
                fontSize={10}
                fontWeight={600}
                fill={color}
                className="font-mono"
              >
                {LABELS[c.category]} {finalPct}%
              </text>
            </g>
          )
        })}
      </svg>

      {/* Transparent censoring disclosure strip */}
      <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 border-t border-rule pt-2.5 font-mono text-[0.7rem] text-ink-muted tabular">
        <span>
          n={summary.totalObserved.toLocaleString('en-US')} tracked · {summary.stillActiveCount.toLocaleString('en-US')} still active (right-censored) ·{' '}
          {summary.excludedLeftCensored.toLocaleString('en-US')} pre-Jan-2 excluded
        </span>
        <span>
          {summary.exactRemovedCount.toLocaleString('en-US')} exact removals ·{' '}
          {summary.unrecordedEndCount.toLocaleString('en-US')} Era-1 bounds (last seen)
        </span>
      </div>
    </div>
  )
}
