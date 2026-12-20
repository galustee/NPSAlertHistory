'use client'

import { useRouter } from 'next/navigation'
import { useMemo, useState } from 'react'
import type { ParkBehaviorPoint, ParkBehaviorSummary } from '@/lib/analytics'
import { computeWilsonFunnel } from '@/lib/data-science'
import { parkPath } from '@/lib/paths'

const fmt = (n: number) => n.toLocaleString('en-US')

const W = 780
const H = 360
const PAD = { top: 28, right: 28, bottom: 44, left: 64 }

type YMetric = 'severeShare' | 'versionsPerAlert' | 'staleActiveShare'

const Y_LABEL: Record<YMetric, string> = {
  severeShare: 'Closure & Danger share (%)',
  versionsPerAlert: 'Avg versions per alert',
  staleActiveShare: 'Active alerts stale 180+ d (%)',
}

function isNationalPark(p: ParkBehaviorPoint): boolean {
  return p.group === 'National Park'
}

/** Short human-readable label (never bare 4-letter codes on a public chart). */
function shortParkName(name: string): string {
  return name
    .replace(/\s+National\s+Park\s+and\s+Preserve$/i, '')
    .replace(/\s+National\s+Park$/i, '')
    .replace(/\s+National\s+Monument$/i, ' NM')
    .replace(/\s+National\s+Seashore$/i, ' NS')
    .replace(/\s+National\s+Recreation\s+Area$/i, ' NRA')
    .replace(/\s+National\s+Historic\s+Site$/i, ' NHS')
    .replace(/\s+National\s+Historical\s+Park$/i, ' NHP')
    .replace(/\s+National\s+Military\s+Park$/i, ' NMP')
    .replace(/\s+Parkway$/i, ' Pkwy')
    .trim()
}

/**
 * Park profile scatterplot with:
 * - Y-axis switcher (Closure/Danger %, Versions/alert, Stale active %)
 * - 95% Wilson binomial funnel contours on Closure/Danger % to separate real
 *   outliers from small-denominator noise (e.g. 2/3 severe = 67%).
 * - Readable short park names placed directly on notable outliers.
 */
export default function ParkBehaviorChart({ behavior }: { behavior: ParkBehaviorSummary }) {
  const router = useRouter()
  const [scope, setScope] = useState<'all' | 'np'>('all')
  const [yMetric, setYMetric] = useState<YMetric>('severeShare')
  const [hovered, setHovered] = useState<ParkBehaviorPoint | null>(null)

  const points = useMemo(
    () => (scope === 'np' ? behavior.points.filter(isNationalPark) : behavior.points),
    [behavior.points, scope]
  )

  const npCount = useMemo(() => behavior.points.filter(isNationalPark).length, [behavior.points])
  const funnel = useMemo(() => computeWilsonFunnel(points), [points])

  const innerW = W - PAD.left - PAD.right
  const innerH = H - PAD.top - PAD.bottom

  const { minX, maxX, xTicks } = useMemo(() => {
    const vals = points.map((p) => Math.max(1, p.alerts))
    const lo = Math.max(1, Math.min(...vals, 1))
    const hi = Math.max(...vals, 10)
    const ticks = [1, 2, 5, 10, 20, 50, 100, 200, 500, 1000].filter((t) => t >= lo * 0.8 && t <= hi * 1.25)
    return { minX: Math.log10(lo * 0.85), maxX: Math.log10(hi * 1.15), xTicks: ticks }
  }, [points])

  const maxVersions = useMemo(
    () => Math.max(2, Math.ceil(Math.max(1, ...points.map((p) => p.versionsPerAlert)))),
    [points]
  )

  const yValue = (p: ParkBehaviorPoint) => p[yMetric]
  const yDomainMax = yMetric === 'versionsPerAlert' ? maxVersions : 1

  const yTicks = useMemo(() => {
    if (yMetric === 'versionsPerAlert') {
      const step = maxVersions <= 5 ? 1 : maxVersions <= 12 ? 2 : Math.ceil(maxVersions / 5)
      const arr: number[] = []
      for (let v = 1; v <= maxVersions; v += step) arr.push(v)
      return arr
    }
    return [0, 0.25, 0.5, 0.75, 1]
  }, [yMetric, maxVersions])

  const xPos = (alerts: number) => {
    const lx = Math.log10(Math.max(1, alerts))
    const frac = (lx - minX) / Math.max(0.1, maxX - minX)
    return PAD.left + Math.min(1, Math.max(0, frac)) * innerW
  }

  const yPos = (val: number) => {
    const minY = yMetric === 'versionsPerAlert' ? 1 : 0
    const frac = (val - minY) / Math.max(0.1, yDomainMax - minY)
    return PAD.top + (1 - Math.min(1, Math.max(0, frac))) * (innerH - 4)
  }

  const medVal = useMemo(() => {
    if (points.length === 0) return 0
    const s = [...points.map(yValue)].sort((a, b) => a - b)
    const m = Math.floor(s.length / 2)
    return s.length % 2 === 1 ? s[m] : (s[m - 1] + s[m]) / 2
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [points, yMetric])

  // Build SVG path for the 95% binomial funnel ribbon around system-wide severeShare.
  const funnelPath = useMemo(() => {
    if (yMetric !== 'severeShare' || funnel.bounds.length < 2) return null
    const upper = funnel.bounds.map((b, i) => `${i === 0 ? 'M' : 'L'}${xPos(b.n).toFixed(1)},${yPos(b.high).toFixed(1)}`)
    const lower = [...funnel.bounds]
      .reverse()
      .map((b) => `L${xPos(b.n).toFixed(1)},${yPos(b.low).toFixed(1)}`)
    return `${upper.join(' ')} ${lower.join(' ')} Z`
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [yMetric, funnel, minX, maxX])

  const drawOrder = useMemo(
    () => [...points].sort((a, b) => Number(isNationalPark(a)) - Number(isNationalPark(b))),
    [points]
  )

  const labeled = useMemo(() => {
    const scored = [...points].sort((a, b) => {
      const outA = yMetric === 'severeShare' && funnel.statusByCode[a.code] !== 'within' ? 1.6 : 0
      const outB = yMetric === 'severeShare' && funnel.statusByCode[b.code] !== 'within' ? 1.6 : 0
      const boostA = isNationalPark(a) ? 0.8 : 0
      const boostB = isNationalPark(b) ? 0.8 : 0
      const sA = Math.log10(a.alerts + 1) * 1.3 + (yValue(a) / Math.max(0.1, yDomainMax)) * 1.4 + boostA + outA
      const sB = Math.log10(b.alerts + 1) * 1.3 + (yValue(b) / Math.max(0.1, yDomainMax)) * 1.4 + boostB + outB
      return sB - sA
    })
    const chosen: { p: ParkBehaviorPoint; x: number; y: number; text: string }[] = []
    for (const p of scored) {
      if (chosen.length >= 9) break
      const x = xPos(p.alerts)
      const y = yPos(yValue(p))
      const text = shortParkName(p.name)
      const collides = chosen.some((c) => Math.abs(c.x - x) < 76 && Math.abs(c.y - y) < 16)
      if (!collides) chosen.push({ p, x, y, text })
    }
    return chosen
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [points, minX, maxX, yMetric, funnel, yDomainMax])

  const formatMetric = (p: ParkBehaviorPoint) => {
    if (yMetric === 'severeShare') return `${fmt(p.severeAlerts)}/${fmt(p.alerts)} severe (${Math.round(p.severeShare * 100)}%)`
    if (yMetric === 'versionsPerAlert') return `${p.versionsPerAlert} versions/alert (${fmt(p.versions)} total)`
    return `${Math.round(p.staleActiveShare * 100)}% active stale 180+ d`
  }

  const aboveCount = useMemo(
    () => points.filter((p) => funnel.statusByCode[p.code] === 'above').length,
    [points, funnel]
  )

  return (
    <div className="border border-rule bg-surface p-4 sm:p-5">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="min-h-5 font-mono text-xs tabular" aria-live="polite">
          {hovered ? (
            <span className="flex flex-wrap items-center gap-x-2 text-ink">
              <strong className="font-sans font-semibold">{hovered.name}</strong>
              <span aria-hidden="true" className="text-ink-muted">·</span>
              <span>{fmt(hovered.alerts)} alerts</span>
              <span aria-hidden="true" className="text-ink-muted">·</span>
              <span>{formatMetric(hovered)}</span>
            </span>
          ) : (
            <span className="text-ink-muted">
              {yMetric === 'severeShare'
                ? `${fmt(points.length)} parks · system mean ${Math.round(funnel.meanShare * 100)}% severe · ${aboveCount} above 95% funnel`
                : `${fmt(points.length)} parks · median ${yMetric === 'versionsPerAlert' ? medVal.toFixed(1) : `${Math.round(medVal * 100)}%`}`}
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div role="group" aria-label="Y-axis metric" className="inline-flex border border-rule bg-paper text-xs">
            {(
              [
                ['severeShare', 'Severe %'],
                ['versionsPerAlert', 'Edit churn'],
                ['staleActiveShare', 'Stale %'],
              ] as const
            ).map(([k, label], idx) => (
              <button
                key={k}
                type="button"
                aria-pressed={yMetric === k}
                onClick={() => setYMetric(k)}
                className={`cursor-pointer px-2.5 py-1 font-medium transition-colors ${idx > 0 ? 'border-l border-rule' : ''} ${
                  yMetric === k ? 'bg-band text-band-ink' : 'text-ink-muted hover:text-ink'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          {npCount > 0 && npCount < behavior.points.length && (
            <div role="group" aria-label="Filter parks in scatterplot" className="inline-flex border border-rule bg-paper text-xs">
              <button
                type="button"
                aria-pressed={scope === 'all'}
                onClick={() => setScope('all')}
                className={`cursor-pointer px-2.5 py-1 font-medium transition-colors ${
                  scope === 'all' ? 'bg-band text-band-ink' : 'text-ink-muted hover:text-ink'
                }`}
              >
                All ({behavior.points.length})
              </button>
              <button
                type="button"
                aria-pressed={scope === 'np'}
                onClick={() => setScope('np')}
                className={`cursor-pointer border-l border-rule px-2.5 py-1 font-medium transition-colors ${
                  scope === 'np' ? 'bg-band text-band-ink' : 'text-ink-muted hover:text-ink'
                }`}
              >
                NPs ({npCount})
              </button>
            </div>
          )}
        </div>
      </div>

      <svg
        viewBox={`0 0 ${W} ${H}`}
        className="block h-auto w-full"
        role="img"
        aria-label={`Scatterplot of ${points.length} NPS units comparing total alerts recorded (log scale) against ${Y_LABEL[yMetric]}.`}
        onMouseLeave={() => setHovered(null)}
      >
        {/* Y gridlines & ticks */}
        {yTicks.map((t) => {
          const y = yPos(t)
          return (
            <g key={t}>
              <line x1={PAD.left} x2={W - PAD.right} y1={y} y2={y} stroke="var(--rule)" strokeWidth={1} strokeOpacity={0.55} />
              <text x={PAD.left - 8} y={y + 3.5} textAnchor="end" fontSize={10.5} fill="var(--ink-muted)">
                {yMetric === 'versionsPerAlert' ? t : `${Math.round(t * 100)}%`}
              </text>
            </g>
          )
        })}

        {/* X gridlines & ticks */}
        {xTicks.map((t) => {
          const x = xPos(t)
          return (
            <g key={t}>
              <line x1={x} x2={x} y1={PAD.top} y2={H - PAD.bottom} stroke="var(--rule)" strokeWidth={1} strokeOpacity={0.4} />
              <text x={x} y={H - PAD.bottom + 16} textAnchor="middle" fontSize={10.5} fill="var(--ink-muted)">
                {t}
              </text>
            </g>
          )
        })}

        {/* 95% Binomial Funnel Band (Severe % only) */}
        {funnelPath && (
          <>
            <path d={funnelPath} fill="var(--paper-raised)" fillOpacity={0.65} stroke="var(--rule)" strokeDasharray="3 3" strokeWidth={1} />
            <line
              x1={PAD.left}
              x2={W - PAD.right}
              y1={yPos(funnel.meanShare)}
              y2={yPos(funnel.meanShare)}
              stroke="var(--ink-muted)"
              strokeWidth={1.1}
              strokeDasharray="4 4"
            />
            <text
              x={W - PAD.right - 4}
              y={yPos(funnel.meanShare) - 5}
              textAnchor="end"
              fontSize={9.5}
              fill="var(--ink-muted)"
            >
              Mean {Math.round(funnel.meanShare * 100)}%
            </text>
          </>
        )}

        {/* Median line for non-funnel metrics */}
        {yMetric !== 'severeShare' && (
          <line
            x1={PAD.left}
            x2={W - PAD.right}
            y1={yPos(medVal)}
            y2={yPos(medVal)}
            stroke="var(--ink-muted)"
            strokeWidth={1}
            strokeDasharray="4 4"
          />
        )}

        {/* Axes */}
        <line x1={PAD.left} x2={W - PAD.right} y1={H - PAD.bottom} y2={H - PAD.bottom} stroke="var(--rule-strong)" strokeWidth={1} />
        <line x1={PAD.left} x2={PAD.left} y1={PAD.top} y2={H - PAD.bottom} stroke="var(--rule-strong)" strokeWidth={1} />

        {/* Axis titles placed directly on axes */}
        <text x={PAD.left + innerW / 2} y={H - 8} textAnchor="middle" fontSize={10.5} fill="var(--ink-muted)">
          Alerts recorded (log scale)
        </text>
        <text
          transform={`translate(16 ${PAD.top + innerH / 2}) rotate(-90)`}
          textAnchor="middle"
          fontSize={10.5}
          fill="var(--ink-muted)"
        >
          {Y_LABEL[yMetric]}
        </text>

        {/* Data dots */}
        {drawOrder.map((p) => {
          const cx = xPos(p.alerts)
          const cy = yPos(yValue(p))
          const isNP = isNationalPark(p)
          const isHov = hovered?.code === p.code
          const status = funnel.statusByCode[p.code]
          const isOutlier = yMetric === 'severeShare' && status !== 'within'
          const r = isHov ? 7 : isNP ? 5 : 3.8
          const fill =
            yMetric === 'severeShare'
              ? status === 'above'
                ? 'var(--viz-up)'
                : status === 'below'
                  ? 'var(--viz-down)'
                  : isNP
                    ? 'var(--band-accent)'
                    : 'var(--viz-neutral)'
              : isNP
                ? 'var(--band-accent)'
                : 'var(--chart)'
          return (
            <circle
              key={p.code}
              cx={cx}
              cy={cy}
              r={r}
              fill={fill}
              fillOpacity={isHov ? 1 : isOutlier || isNP ? 0.9 : 0.48}
              stroke={isHov ? 'var(--ink)' : 'var(--surface)'}
              strokeWidth={isHov ? 1.8 : 0.9}
              className="cursor-pointer transition-all"
              onMouseEnter={() => setHovered(p)}
              onClick={() => router.push(parkPath(p.code))}
            >
              <title>
                {p.name}: {p.alerts} alerts, {formatMetric(p)}
              </title>
            </circle>
          )
        })}

        {/* Readable outlier park names */}
        {labeled.map(({ p, x, y, text }) => {
          const alignRight = x > W - PAD.right - 95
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
              className="pointer-events-none select-none"
            >
              {text}
            </text>
          )
        })}
      </svg>

      {/* Legend */}
      <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 font-mono text-[0.7rem] text-ink-muted">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
          {yMetric === 'severeShare' ? (
            <>
              <span className="inline-flex items-center gap-1.5">
                <span className="inline-block h-2.5 w-2.5 rounded-full" style={{ background: 'var(--viz-up)' }} />
                Above 95% funnel
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="inline-block h-2.5 w-2.5 rounded-full" style={{ background: 'var(--viz-down)' }} />
                Below 95% funnel
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="inline-block h-2.5 w-2.5 border border-rule bg-paper-raised" />
                Expected 95% range
              </span>
            </>
          ) : (
            <>
              <span className="inline-flex items-center gap-1.5">
                <span className="inline-block h-2.5 w-2.5 rounded-full bg-band-accent" />
                National Park
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="inline-block h-2.5 w-2.5 rounded-full bg-chart opacity-80" />
                Other NPS unit
              </span>
            </>
          )}
        </div>
        <span>Units with 3+ alerts shown when n &gt; 25</span>
      </div>
    </div>
  )
}
