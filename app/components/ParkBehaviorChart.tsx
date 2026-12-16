'use client'

import { useRouter } from 'next/navigation'
import { useMemo, useState } from 'react'
import type { ParkBehaviorPoint, ParkBehaviorSummary } from '@/lib/analytics'
import { parkPath } from '@/lib/paths'

const fmt = (n: number) => n.toLocaleString('en-US')

const W = 760
const H = 340
const PAD = { top: 26, right: 24, bottom: 42, left: 52 }

function isNationalPark(p: ParkBehaviorPoint): boolean {
  return p.group === 'National Park'
}

/**
 * 2D Park Severity Scatterplot:
 * - X-axis: 1-yr alerts recorded (log scale)
 * - Y-axis: Closure & Danger share (0%–100%)
 * - Highlights National Parks vs other NPS units; dashed crosshairs show medians.
 */
export default function ParkBehaviorChart({ behavior }: { behavior: ParkBehaviorSummary }) {
  const router = useRouter()
  const [scope, setScope] = useState<'all' | 'np'>('all')
  const [hovered, setHovered] = useState<ParkBehaviorPoint | null>(null)

  const points = useMemo(
    () => (scope === 'np' ? behavior.points.filter(isNationalPark) : behavior.points),
    [behavior.points, scope]
  )

  const npCount = useMemo(() => behavior.points.filter(isNationalPark).length, [behavior.points])

  const innerW = W - PAD.left - PAD.right
  const innerH = H - PAD.top - PAD.bottom

  const { minX, maxX, xTicks } = useMemo(() => {
    const vals = points.map((p) => Math.max(1, p.alerts))
    const lo = Math.max(1, Math.min(...vals, 1))
    const hi = Math.max(...vals, 10)
    const ticks = [1, 3, 10, 30, 100, 300, 1000].filter((t) => t >= lo * 0.8 && t <= hi * 1.25)
    return { minX: Math.log10(lo * 0.85), maxX: Math.log10(hi * 1.15), xTicks: ticks }
  }, [points])

  const yTicks = [0, 0.25, 0.5, 0.75, 1]

  const xPos = (alerts: number) => {
    const lx = Math.log10(Math.max(1, alerts))
    const frac = (lx - minX) / Math.max(0.1, maxX - minX)
    return PAD.left + Math.min(1, Math.max(0, frac)) * innerW
  }

  // Reserve 8px above the X-axis so 0% dots and labels never collide with the axis line.
  const yPos = (share: number) => PAD.top + (1 - Math.min(1, Math.max(0, share))) * (innerH - 8)

  const { medAlerts, medSevere } = useMemo(() => {
    if (points.length === 0) return { medAlerts: 1, medSevere: 0 }
    const med = (arr: number[]) => {
      const s = [...arr].sort((a, b) => a - b)
      const m = Math.floor(s.length / 2)
      return s.length % 2 === 1 ? s[m] : (s[m - 1] + s[m]) / 2
    }
    return {
      medAlerts: Math.round(med(points.map((p) => p.alerts)) * 10) / 10,
      medSevere: med(points.map((p) => p.severeShare)),
    }
  }, [points])

  const medX = xPos(Math.max(1, medAlerts))
  const medY = yPos(medSevere)

  // Draw other units first so National Park dots sit crisply on top.
  const drawOrder = useMemo(
    () => [...points].sort((a, b) => Number(isNationalPark(a)) - Number(isNationalPark(b))),
    [points]
  )

  // Pick up to 9 non-overlapping notable parks to annotate with 4-letter codes.
  const labeled = useMemo(() => {
    const scored = [...points].sort((a, b) => {
      const boostA = isNationalPark(a) ? 1.2 : 0
      const boostB = isNationalPark(b) ? 1.2 : 0
      const scoreA = Math.log10(a.alerts + 1) * 1.5 + a.severeShare * 1.4 + boostA
      const scoreB = Math.log10(b.alerts + 1) * 1.5 + b.severeShare * 1.4 + boostB
      return scoreB - scoreA
    })
    const chosen: { p: ParkBehaviorPoint; x: number; y: number }[] = []
    for (const p of scored) {
      if (chosen.length >= 9) break
      const x = xPos(p.alerts)
      const y = yPos(p.severeShare)
      const collides = chosen.some((c) => Math.abs(c.x - x) < 46 && Math.abs(c.y - y) < 16)
      if (!collides) chosen.push({ p, x, y })
    }
    return chosen
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [points, minX, maxX])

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
              <span>
                {fmt(hovered.severeAlerts)} closure/danger ({Math.round(hovered.severeShare * 100)}%)
              </span>
            </span>
          ) : (
            <span className="text-ink-muted">
              {fmt(points.length)} parks · median {medAlerts} alerts · {Math.round(medSevere * 100)}% closure/danger
            </span>
          )}
        </div>

        {npCount > 0 && npCount < behavior.points.length && (
          <div role="group" aria-label="Filter parks in scatterplot" className="inline-flex shrink-0 border border-rule bg-paper text-xs">
            <button
              type="button"
              aria-pressed={scope === 'all'}
              onClick={() => setScope('all')}
              className={`cursor-pointer px-2.5 py-1 font-medium transition-colors ${
                scope === 'all' ? 'bg-band text-band-ink' : 'text-ink-muted hover:text-ink'
              }`}
            >
              All units ({behavior.points.length})
            </button>
            <button
              type="button"
              aria-pressed={scope === 'np'}
              onClick={() => setScope('np')}
              className={`cursor-pointer border-l border-rule px-2.5 py-1 font-medium transition-colors ${
                scope === 'np' ? 'bg-band text-band-ink' : 'text-ink-muted hover:text-ink'
              }`}
            >
              National Parks ({npCount})
            </button>
          </div>
        )}
      </div>

      <svg
        viewBox={`0 0 ${W} ${H}`}
        className="block h-auto w-full"
        role="img"
        aria-label={`Scatterplot of ${points.length} National Park Service units comparing 1-year alert count against share of closure and danger alerts.`}
        onMouseLeave={() => setHovered(null)}
      >
        {/* Y gridlines & ticks */}
        {yTicks.map((t) => {
          const y = yPos(t)
          return (
            <g key={t}>
              <line x1={PAD.left} x2={W - PAD.right} y1={y} y2={y} stroke="var(--rule)" strokeWidth={1} strokeOpacity={0.6} />
              <text x={PAD.left - 8} y={y + 3.5} textAnchor="end" fontSize={10.5} fill="var(--ink-muted)">
                {Math.round(t * 100)}%
              </text>
            </g>
          )
        })}

        {/* X gridlines & ticks */}
        {xTicks.map((t) => {
          const x = xPos(t)
          return (
            <g key={t}>
              <line x1={x} x2={x} y1={PAD.top} y2={H - PAD.bottom} stroke="var(--rule)" strokeWidth={1} strokeOpacity={0.45} />
              <text x={x} y={H - PAD.bottom + 15} textAnchor="middle" fontSize={10.5} fill="var(--ink-muted)">
                {t}
              </text>
            </g>
          )
        })}

        {/* Median crosshairs */}
        <line x1={medX} x2={medX} y1={PAD.top} y2={H - PAD.bottom} stroke="var(--ink-muted)" strokeWidth={1} strokeDasharray="4 4" strokeOpacity={0.65} />
        <line x1={PAD.left} x2={W - PAD.right} y1={medY} y2={medY} stroke="var(--ink-muted)" strokeWidth={1} strokeDasharray="4 4" strokeOpacity={0.65} />

        {/* Quiet top-edge quadrant labels outside dot clusters */}
        <text x={PAD.left + 6} y={PAD.top - 8} textAnchor="start" fontSize={9.5} fill="var(--ink-muted)">
          FEWER ALERTS · MOSTLY SEVERE
        </text>
        <text x={W - PAD.right} y={PAD.top - 8} textAnchor="end" fontSize={9.5} fill="var(--ink-muted)">
          HIGH VOLUME · MOSTLY SEVERE
        </text>

        {/* Axes */}
        <line x1={PAD.left} x2={W - PAD.right} y1={H - PAD.bottom} y2={H - PAD.bottom} stroke="var(--rule-strong)" strokeWidth={1} />
        <line x1={PAD.left} x2={PAD.left} y1={PAD.top} y2={H - PAD.bottom} stroke="var(--rule-strong)" strokeWidth={1} />

        {/* Axis title */}
        <text x={PAD.left + innerW / 2} y={H - 8} textAnchor="middle" fontSize={10.5} fill="var(--ink-muted)">
          Alerts recorded (log scale)
        </text>

        {/* Data dots */}
        {drawOrder.map((p) => {
          const cx = xPos(p.alerts)
          const cy = yPos(p.severeShare)
          const isNP = isNationalPark(p)
          const isHov = hovered?.code === p.code
          const r = isHov ? 7 : isNP ? 5 : 3.8
          return (
            <circle
              key={p.code}
              cx={cx}
              cy={cy}
              r={r}
              fill={isNP ? 'var(--band-accent)' : 'var(--chart)'}
              fillOpacity={isHov ? 1 : isNP ? 0.92 : 0.65}
              stroke={isHov ? 'var(--ink)' : 'var(--surface)'}
              strokeWidth={isHov ? 1.8 : 1}
              className="cursor-pointer transition-all"
              onMouseEnter={() => setHovered(p)}
              onClick={() => router.push(parkPath(p.code))}
            >
              <title>
                {p.name}: {p.alerts} alerts, {p.severeAlerts} closure/danger ({Math.round(p.severeShare * 100)}%)
              </title>
            </circle>
          )
        })}

        {/* Auto-labeled notable park codes */}
        {labeled.map(({ p, x, y }) => {
          const alignRight = x > W - PAD.right - 48
          const nearBottom = y > H - PAD.bottom - 18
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

      {/* Legend */}
      <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 font-mono text-[0.7rem] text-ink-muted">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block h-2.5 w-2.5 rounded-full bg-band-accent" />
            National Park
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block h-2.5 w-2.5 rounded-full bg-chart opacity-80" />
            Other NPS unit
          </span>
        </div>
        <span>Y-axis: % Park Closure or Danger · Dashed: medians</span>
      </div>
    </div>
  )
}
