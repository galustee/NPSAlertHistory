'use client'

import { useRouter } from 'next/navigation'
import { useMemo, useState } from 'react'
import type { ParkBehaviorPoint, ParkBehaviorSummary } from '@/lib/analytics'
import { parkPath } from '@/lib/paths'

const fmt = (n: number) => n.toLocaleString('en-US')

const W = 760
const H = 340
const PAD = { top: 24, right: 24, bottom: 42, left: 52 }

function dotColor(p: ParkBehaviorPoint): string {
  if (p.severeShare >= 0.55) return 'var(--cat-danger)'
  if (p.severeShare >= 0.25) return 'var(--band-accent)'
  return 'var(--chart)'
}

/**
 * 2D Park Alert Behavior Scatterplot:
 * - X-axis: 1-yr alerts recorded (log scale)
 * - Y-axis: toggleable between Versions/alert (edit churn) and % Closure + Danger
 * - Dashed median crosshairs divide parks into four operational quadrants.
 */
export default function ParkBehaviorChart({ behavior }: { behavior: ParkBehaviorSummary }) {
  const router = useRouter()
  const [yMode, setYMode] = useState<'churn' | 'severity'>('churn')
  const [hovered, setHovered] = useState<ParkBehaviorPoint | null>(null)

  const { points } = behavior
  const innerW = W - PAD.left - PAD.right
  const innerH = H - PAD.top - PAD.bottom

  const { minX, maxX, xTicks } = useMemo(() => {
    const vals = points.map((p) => Math.max(1, p.alerts))
    const lo = Math.max(1, Math.min(...vals, 1))
    const hi = Math.max(...vals, 10)
    const ticks = [1, 3, 10, 30, 100, 300, 1000].filter((t) => t >= lo * 0.8 && t <= hi * 1.25)
    return { minX: Math.log10(lo * 0.85), maxX: Math.log10(hi * 1.15), xTicks: ticks }
  }, [points])

  const { maxY, yTicks } = useMemo(() => {
    if (yMode === 'severity') {
      return { maxY: 1, yTicks: [0, 0.25, 0.5, 0.75, 1] }
    }
    const rawMax = Math.max(2, ...points.map((p) => p.versionsPerAlert))
    // Cap display at a clean ceiling so one extreme outlier doesn't crush the field.
    const ceil = rawMax <= 5 ? Math.ceil(rawMax) : Math.ceil(rawMax / 2) * 2
    const step = ceil <= 6 ? 1 : ceil <= 12 ? 2 : Math.ceil(ceil / 5)
    const ticks: number[] = []
    for (let v = 1; v <= ceil; v += step) ticks.push(v)
    if (ticks[ticks.length - 1] !== ceil) ticks.push(ceil)
    return { maxY: ceil, yTicks: ticks }
  }, [points, yMode])

  const xPos = (alerts: number) => {
    const lx = Math.log10(Math.max(1, alerts))
    const frac = (lx - minX) / Math.max(0.1, maxX - minX)
    return PAD.left + Math.min(1, Math.max(0, frac)) * innerW
  }

  const yPos = (p: ParkBehaviorPoint) => {
    const val = yMode === 'severity' ? p.severeShare : p.versionsPerAlert
    const minVal = yMode === 'severity' ? 0 : 1
    const frac = (val - minVal) / Math.max(0.1, maxY - minVal)
    // Reserve 8px above the X-axis so baseline dots and labels never collide with the axis rule.
    return PAD.top + (1 - Math.min(1, Math.max(0, frac))) * (innerH - 8)
  }

  const medX = xPos(Math.max(1, behavior.medianAlerts))
  const medY =
    yMode === 'severity'
      ? PAD.top + (1 - behavior.medianSevereShare) * (innerH - 8)
      : PAD.top +
        (1 - Math.min(1, Math.max(0, (behavior.medianVersionsPerAlert - 1) / Math.max(0.1, maxY - 1)))) *
          (innerH - 8)

  // Pick up to 8 non-overlapping outlier parks to annotate with 4-letter codes.
  const labeled = useMemo(() => {
    const scored = [...points].sort((a, b) => {
      const scoreA =
        Math.log10(a.alerts + 1) * 1.4 +
        (yMode === 'severity' ? a.severeShare * 2 : a.versionsPerAlert * 0.6)
      const scoreB =
        Math.log10(b.alerts + 1) * 1.4 +
        (yMode === 'severity' ? b.severeShare * 2 : b.versionsPerAlert * 0.6)
      return scoreB - scoreA
    })
    const chosen: { p: ParkBehaviorPoint; x: number; y: number }[] = []
    for (const p of scored) {
      if (chosen.length >= 8) break
      const x = xPos(p.alerts)
      const y = yPos(p)
      const collides = chosen.some((c) => Math.abs(c.x - x) < 44 && Math.abs(c.y - y) < 16)
      if (!collides) chosen.push({ p, x, y })
    }
    return chosen
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [points, yMode, minX, maxX, maxY])

  const yLabel = (v: number) => (yMode === 'severity' ? `${Math.round(v * 100)}%` : `${v}×`)

  return (
    <div className="border border-rule bg-surface p-4 sm:p-5">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="min-h-5 font-mono text-xs tabular" aria-live="polite">
          {hovered ? (
            <span className="flex flex-wrap items-center gap-x-2 text-ink">
              <strong className="font-sans font-semibold">{hovered.name}</strong>
              <span className="text-ink-muted">({hovered.code.toUpperCase()})</span>
              <span aria-hidden="true" className="text-ink-muted">·</span>
              <span>{fmt(hovered.alerts)} alerts</span>
              <span aria-hidden="true" className="text-ink-muted">·</span>
              <span>{hovered.versionsPerAlert.toFixed(1)}× ver/alert</span>
              <span aria-hidden="true" className="text-ink-muted">·</span>
              <span>{Math.round(hovered.severeShare * 100)}% severe</span>
            </span>
          ) : (
            <span className="text-ink-muted">
              {fmt(points.length)} parks · median {behavior.medianAlerts} alerts ·{' '}
              {yMode === 'churn'
                ? `${behavior.medianVersionsPerAlert.toFixed(1)}× ver/alert`
                : `${Math.round(behavior.medianSevereShare * 100)}% severe`}
            </span>
          )}
        </div>

        <div role="group" aria-label="Scatterplot Y-axis metric" className="inline-flex shrink-0 border border-rule bg-paper text-xs">
          <button
            type="button"
            aria-pressed={yMode === 'churn'}
            onClick={() => setYMode('churn')}
            className={`cursor-pointer px-2.5 py-1 font-medium transition-colors ${
              yMode === 'churn' ? 'bg-band text-band-ink' : 'text-ink-muted hover:text-ink'
            }`}
          >
            Versions / alert
          </button>
          <button
            type="button"
            aria-pressed={yMode === 'severity'}
            onClick={() => setYMode('severity')}
            className={`cursor-pointer border-l border-rule px-2.5 py-1 font-medium transition-colors ${
              yMode === 'severity' ? 'bg-band text-band-ink' : 'text-ink-muted hover:text-ink'
            }`}
          >
            Closure &amp; Danger %
          </button>
        </div>
      </div>

      <svg
        viewBox={`0 0 ${W} ${H}`}
        className="block h-auto w-full"
        role="img"
        aria-label={`Scatterplot of ${points.length} National Park Service units comparing 1-year alert volume against ${yMode === 'churn' ? 'average versions per alert' : 'share of closure and danger alerts'}.`}
        onMouseLeave={() => setHovered(null)}
      >
        {/* Y gridlines & ticks */}
        {yTicks.map((t) => {
          const minVal = yMode === 'severity' ? 0 : 1
          const y = PAD.top + (1 - (t - minVal) / Math.max(0.1, maxY - minVal)) * (innerH - 8)
          return (
            <g key={t}>
              <line x1={PAD.left} x2={W - PAD.right} y1={y} y2={y} stroke="var(--rule)" strokeWidth={1} strokeOpacity={0.65} />
              <text x={PAD.left - 8} y={y + 3.5} textAnchor="end" fontSize={10.5} fill="var(--ink-muted)">
                {yLabel(t)}
              </text>
            </g>
          )
        })}

        {/* X gridlines & ticks */}
        {xTicks.map((t) => {
          const x = xPos(t)
          return (
            <g key={t}>
              <line x1={x} x2={x} y1={PAD.top} y2={H - PAD.bottom} stroke="var(--rule)" strokeWidth={1} strokeOpacity={0.5} />
              <text x={x} y={H - PAD.bottom + 15} textAnchor="middle" fontSize={10.5} fill="var(--ink-muted)">
                {t}
              </text>
            </g>
          )
        })}

        {/* Median crosshairs */}
        <line x1={medX} x2={medX} y1={PAD.top} y2={H - PAD.bottom} stroke="var(--ink-muted)" strokeWidth={1} strokeDasharray="4 4" strokeOpacity={0.7} />
        <line x1={PAD.left} x2={W - PAD.right} y1={medY} y2={medY} stroke="var(--ink-muted)" strokeWidth={1} strokeDasharray="4 4" strokeOpacity={0.7} />

        {/* Subtle quadrant labels */}
        <text x={W - PAD.right - 4} y={PAD.top + 12} textAnchor="end" fontSize={9.5} fill="var(--ink-muted)" opacity={0.85}>
          {yMode === 'churn' ? 'HIGH VOLUME · FREQUENT EDITS' : 'HIGH VOLUME · HIGH SEVERITY'}
        </text>
        <text x={W - PAD.right - 4} y={H - PAD.bottom - 14} textAnchor="end" fontSize={9.5} fill="var(--ink-muted)" opacity={0.85}>
          {yMode === 'churn' ? 'HIGH VOLUME · RARELY EDITED' : 'HIGH VOLUME · MOSTLY INFO/CAUTION'}
        </text>

        {/* Axes */}
        <line x1={PAD.left} x2={W - PAD.right} y1={H - PAD.bottom} y2={H - PAD.bottom} stroke="var(--rule-strong)" strokeWidth={1} />
        <line x1={PAD.left} x2={PAD.left} y1={PAD.top} y2={H - PAD.bottom} stroke="var(--rule-strong)" strokeWidth={1} />

        {/* Axis title */}
        <text x={PAD.left + innerW / 2} y={H - 8} textAnchor="middle" fontSize={10.5} fill="var(--ink-muted)">
          Alerts recorded (log scale)
        </text>

        {/* Data dots */}
        {points.map((p) => {
          const cx = xPos(p.alerts)
          const cy = yPos(p)
          const isHov = hovered?.code === p.code
          const r = isHov ? 6.5 : 4.2
          return (
            <circle
              key={p.code}
              cx={cx}
              cy={cy}
              r={r}
              fill={dotColor(p)}
              fillOpacity={isHov ? 1 : 0.78}
              stroke={isHov ? 'var(--ink)' : 'var(--surface)'}
              strokeWidth={isHov ? 1.8 : 1}
              className="cursor-pointer transition-all"
              onMouseEnter={() => setHovered(p)}
              onClick={() => router.push(parkPath(p.code))}
            >
              <title>
                {p.name}: {p.alerts} alerts, {p.versionsPerAlert.toFixed(1)} ver/alert, {Math.round(p.severeShare * 100)}% severe
              </title>
            </circle>
          )
        })}

        {/* Auto-labeled outlier park codes */}
        {labeled.map(({ p, x, y }) => {
          const alignRight = x > W - PAD.right - 45
          const nearBottom = y > H - PAD.bottom - 16
          return (
            <text
              key={p.code}
              x={alignRight ? x - 7 : x + 7}
              y={nearBottom ? y - 6 : y + 3.5}
              textAnchor={alignRight ? 'end' : 'start'}
              fontSize={9.5}
              fontWeight={600}
              fill="var(--ink)"
              className="pointer-events-none select-none font-mono"
            >
              {p.code.toUpperCase()}
            </text>
          )
        })}
      </svg>

      {/* Color legend */}
      <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 font-mono text-[0.7rem] text-ink-muted">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
          <span>Severity share:</span>
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block h-2.5 w-2.5 rounded-full bg-chart" />
            &lt;25%
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block h-2.5 w-2.5 rounded-full bg-band-accent" />
            25–54%
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block h-2.5 w-2.5 rounded-full bg-[var(--cat-danger)]" />
            55%+ closure/danger
          </span>
        </div>
        <span>Dashed lines: medians</span>
      </div>
    </div>
  )
}
