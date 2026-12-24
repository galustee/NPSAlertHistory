'use client'

import Link from '@/app/components/Link'
import { useRouter } from 'next/navigation'
import { useMemo, useState } from 'react'
import ParkCombobox from '@/app/components/ParkCombobox'
import { useTrendsFilter } from '@/app/components/TrendsFilterContext'
import type { ParkBehaviorPoint, ParkBehaviorSummary } from '@/lib/analytics'
import { computeWilsonFunnel } from '@/lib/data-science'
import { parkPath } from '@/lib/paths'

const fmt = (n: number) => n.toLocaleString('en-US')

const W = 780
const H = 340
const PAD = { top: 30, right: 28, bottom: 42, left: 48 }
const Y_TICKS = [0, 0.25, 0.5, 0.75, 1]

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
 * Clean park comparison scatterplot comparing total alerts recorded against
 * Closure & Danger share, with a 95% binomial typical-range band, width-aware
 * label collision avoidance, "Find park" pinning, and standout-parks strip.
 */
export default function ParkBehaviorChart({ behavior }: { behavior: ParkBehaviorSummary }) {
  const router = useRouter()
  const filter = useTrendsFilter()
  const [scope, setScope] = useState<'all' | 'np'>('all')
  const [hovered, setHovered] = useState<ParkBehaviorPoint | null>(null)
  const [localPark, setLocalPark] = useState<string | null>(null)

  const pinnedCode = filter ? filter.park : localPark
  const setPinnedCode = filter ? filter.setPark : setLocalPark

  const points = useMemo(
    () => (scope === 'np' ? behavior.points.filter(isNationalPark) : behavior.points),
    [behavior.points, scope]
  )

  const pinnedPoint = useMemo(
    () => (pinnedCode ? behavior.points.find((p) => p.code === pinnedCode) ?? null : null),
    [behavior.points, pinnedCode]
  )

  const parkOptions = useMemo(
    () => behavior.points.map((p) => ({ code: p.code, name: p.name })).sort((a, b) => a.name.localeCompare(b.name)),
    [behavior.points]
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

  const xPos = (alerts: number) => {
    const lx = Math.log10(Math.max(1, alerts))
    const frac = (lx - minX) / Math.max(0.1, maxX - minX)
    return PAD.left + Math.min(1, Math.max(0, frac)) * innerW
  }

  const yPos = (val: number) => PAD.top + (1 - Math.min(1, Math.max(0, val))) * (innerH - 4)

  const funnelPath = useMemo(() => {
    if (funnel.bounds.length < 2) return null
    const upper = funnel.bounds.map((b, i) => `${i === 0 ? 'M' : 'L'}${xPos(b.n).toFixed(1)},${yPos(b.high).toFixed(1)}`)
    const lower = [...funnel.bounds]
      .reverse()
      .map((b) => `L${xPos(b.n).toFixed(1)},${yPos(b.low).toFixed(1)}`)
    return `${upper.join(' ')} ${lower.join(' ')} Z`
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [funnel, minX, maxX])

  // Draw muted points first, notable points on top.
  const drawOrder = useMemo(() => {
    return [...points].sort((a, b) => {
      const rank = (p: ParkBehaviorPoint) => {
        if (funnel.statusByCode[p.code] !== 'within') return 2
        if (isNationalPark(p)) return 1
        return 0
      }
      return rank(a) - rank(b)
    })
  }, [points, funnel])

  // Slightly separate parks sharing identical (alerts, severeShare) coordinates
  // so co-located dots never hide completely behind one another.
  const pointCoords = useMemo(() => {
    const groups = new Map<string, ParkBehaviorPoint[]>()
    for (const p of points) {
      const k = `${p.alerts}|${Math.round(p.severeShare * 1000)}`
      const arr = groups.get(k) ?? []
      arr.push(p)
      groups.set(k, arr)
    }
    const coords = new Map<string, { cx: number; cy: number }>()
    for (const arr of groups.values()) {
      arr.sort((a, b) => a.code.localeCompare(b.code))
      const n = arr.length
      arr.forEach((p, idx) => {
        const baseX = xPos(p.alerts)
        const baseY = yPos(p.severeShare)
        const dx = n === 1 ? 0 : (idx - (n - 1) / 2) * Math.min(8, 22 / n)
        coords.set(p.code, {
          cx: Math.min(W - PAD.right - 4, Math.max(PAD.left + 4, baseX + dx)),
          cy: baseY,
        })
      })
    }
    return coords
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [points, minX, maxX])

  // Width-aware collision check so park labels never overlap on dense production data.
  const labeled = useMemo(() => {
    const scored = [...points].sort((a, b) => {
      const pinA = pinnedCode && a.code === pinnedCode ? 100 : 0
      const pinB = pinnedCode && b.code === pinnedCode ? 100 : 0
      const outA = funnel.statusByCode[a.code] !== 'within' ? 2.2 : 0
      const outB = funnel.statusByCode[b.code] !== 'within' ? 2.2 : 0
      const boostA = isNationalPark(a) ? 0.9 : 0
      const boostB = isNationalPark(b) ? 0.9 : 0
      const sA = pinA + Math.log10(a.alerts + 1) * 1.4 + a.severeShare * 1.1 + boostA + outA
      const sB = pinB + Math.log10(b.alerts + 1) * 1.4 + b.severeShare * 1.1 + boostB + outB
      return sB - sA
    })
    const boxes: { x0: number; x1: number; y0: number; y1: number }[] = []
    const chosen: { p: ParkBehaviorPoint; cx: number; cy: number; tx: number; ty: number; anchor: 'start' | 'end'; text: string }[] = []

    for (const p of scored) {
      if (chosen.length >= 8) break
      const pt = pointCoords.get(p.code)
      const cx = pt ? pt.cx : xPos(p.alerts)
      const cy = pt ? pt.cy : yPos(p.severeShare)
      const text = shortParkName(p.name)
      const w = text.length * 5.6 + 10
      const alignRight = cx > W - PAD.right - w - 10
      const tx = alignRight ? cx - 7 : cx + 7
      const ty = cy > H - PAD.bottom - 18 ? cy - 5 : cy + 3.5
      const x0 = alignRight ? tx - w : tx
      const x1 = x0 + w
      const y0 = ty - 11
      const y1 = ty + 3
      const collides = boxes.some((b) => !(x1 < b.x0 || x0 > b.x1 || y1 < b.y0 || y0 > b.y1))
      if (!collides || p.code === pinnedCode) {
        boxes.push({ x0, x1, y0, y1 })
        chosen.push({ p, cx, cy, tx, ty, anchor: alignRight ? 'end' : 'start', text })
      }
    }
    return chosen
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [points, pointCoords, funnel, pinnedCode])

  const standoutList = useMemo(() => {
    return [...points]
      .filter((p) => funnel.statusByCode[p.code] === 'above')
      .sort((a, b) => b.severeAlerts - a.severeAlerts || b.severeShare - a.severeShare)
      .slice(0, 6)
  }, [points, funnel])

  const formatMetric = (p: ParkBehaviorPoint) =>
    `${fmt(p.severeAlerts)} of ${fmt(p.alerts)} severe (${Math.round(p.severeShare * 100)}%)`

  const aboveCount = useMemo(
    () => points.filter((p) => funnel.statusByCode[p.code] === 'above').length,
    [points, funnel]
  )

  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="min-h-5 font-mono text-xs tabular" aria-live="polite">
          {hovered ? (
            <span className="flex flex-wrap items-center gap-x-2 text-ink">
              <strong className="font-sans font-semibold">{hovered.name}</strong>
              <span aria-hidden="true" className="text-ink-muted">·</span>
              <span>{formatMetric(hovered)}</span>
            </span>
          ) : (
            <span className="text-ink-muted">
              {`${fmt(points.length)} parks · avg ${Math.round(funnel.meanShare * 100)}% closure/danger · ${aboveCount} higher than typical`}
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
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
          <div className="w-40">
            <label htmlFor="behavior-find-park" className="sr-only">
              Find park
            </label>
            <ParkCombobox
              id="behavior-find-park"
              name="park"
              parks={parkOptions}
              placeholder="Find park…"
              clearOnSelect
              onSelectPark={(p) => {
                setPinnedCode(p.code)
                if (scope === 'np') {
                  const match = behavior.points.find((bp) => bp.code === p.code)
                  if (match && !isNationalPark(match)) setScope('all')
                }
              }}
              inputClassName="field-control !min-h-0 py-1 px-2 text-xs"
              menuClassName="right-0 w-72 max-w-[calc(100vw-2rem)]"
            />
          </div>
        </div>
      </div>

      {pinnedPoint && (
        <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2 border-y border-rule py-1.5 font-mono text-xs tabular">
          <span className="flex flex-wrap items-center gap-x-2 text-ink">
            <span className="inline-block h-2.5 w-2.5 rounded-full border-2 border-band-accent" aria-hidden="true" />
            <strong className="font-sans font-semibold">{pinnedPoint.name}</strong>
            <span className="text-ink-muted">·</span>
            <span>{formatMetric(pinnedPoint)}</span>
            <span className="text-ink-muted">(avg {Math.round(funnel.meanShare * 100)}%)</span>
          </span>
          <span className="flex items-center gap-3">
            <Link href={parkPath(pinnedPoint.code)} className="font-sans text-xs no-underline hover:underline">
              Open park →
            </Link>
            <button
              type="button"
              onClick={() => setPinnedCode(null)}
              className="cursor-pointer text-[0.72rem] text-ink-muted underline decoration-rule underline-offset-2 hover:text-ink"
            >
              Clear
            </button>
          </span>
        </div>
      )}

      <svg
        viewBox={`0 0 ${W} ${H}`}
        className="block h-auto w-full"
        role="img"
        aria-label={`Scatterplot of ${points.length} NPS units comparing total alerts recorded (log scale) against share that are Closures or Danger.`}
        onMouseLeave={() => setHovered(null)}
      >
        {/* Horizontal Y-axis title at top-left (no rotated text) */}
        <text x={PAD.left} y={PAD.top - 12} fontSize={10} fontWeight={600} fill="var(--ink-muted)">
          Share that are Closures or Danger
        </text>

        {Y_TICKS.map((t) => {
          const y = yPos(t)
          return (
            <g key={t}>
              <line x1={PAD.left} x2={W - PAD.right} y1={y} y2={y} stroke="var(--rule)" strokeWidth={0.75} strokeOpacity={0.5} />
              <text x={PAD.left - 8} y={y + 3.5} textAnchor="end" fontSize={10} fill="var(--ink-muted)">
                {`${Math.round(t * 100)}%`}
              </text>
            </g>
          )
        })}

        {xTicks.map((t) => {
          const x = xPos(t)
          return (
            <g key={t}>
              <line x1={x} x2={x} y1={PAD.top} y2={H - PAD.bottom} stroke="var(--rule)" strokeWidth={0.75} strokeOpacity={0.35} />
              <text x={x} y={H - PAD.bottom + 15} textAnchor="middle" fontSize={10} fill="var(--ink-muted)">
                {t}
              </text>
            </g>
          )
        })}

        {/* Quiet typical-range band for Closure/Danger share */}
        {funnelPath && (
          <>
            <path d={funnelPath} fill="var(--paper-raised)" fillOpacity={0.48} stroke="var(--rule)" strokeDasharray="3 3" strokeWidth={0.9} />
            <line
              x1={PAD.left}
              x2={W - PAD.right}
              y1={yPos(funnel.meanShare)}
              y2={yPos(funnel.meanShare)}
              stroke="var(--ink-muted)"
              strokeWidth={1}
              strokeDasharray="4 4"
              strokeOpacity={0.75}
            />
            <text
              x={W - PAD.right - 4}
              y={yPos(funnel.meanShare) - 5}
              textAnchor="end"
              fontSize={9.5}
              fill="var(--ink-muted)"
            >
              avg {Math.round(funnel.meanShare * 100)}%
            </text>
          </>
        )}

        <line x1={PAD.left} x2={W - PAD.right} y1={H - PAD.bottom} y2={H - PAD.bottom} stroke="var(--rule-strong)" strokeWidth={1} />
        <text x={PAD.left + innerW / 2} y={H - 8} textAnchor="middle" fontSize={10} fill="var(--ink-muted)">
          Total alerts recorded (log scale)
        </text>

        {drawOrder.map((p) => {
          const pt = pointCoords.get(p.code)
          const cx = pt ? pt.cx : xPos(p.alerts)
          const cy = pt ? pt.cy : yPos(p.severeShare)
          const isNP = isNationalPark(p)
          const isHov = hovered?.code === p.code
          const isPinned = pinnedCode === p.code
          const status = funnel.statusByCode[p.code]
          const isOutlier = status !== 'within'
          const r = isHov || isPinned ? 6.2 : isOutlier ? 4.6 : isNP ? 4.2 : 3.2
          const fill =
            status === 'above'
              ? 'var(--viz-up)'
              : status === 'below'
                ? 'var(--viz-down)'
                : isNP
                  ? 'var(--band-accent)'
                  : 'var(--viz-neutral)'
          return (
            <g key={p.code}>
              {isPinned && (
                <circle
                  cx={cx}
                  cy={cy}
                  r={10.5}
                  fill="none"
                  stroke="var(--band-accent)"
                  strokeWidth={2.2}
                  pointerEvents="none"
                />
              )}
              <circle
                cx={cx}
                cy={cy}
                r={r}
                fill={fill}
                fillOpacity={isHov || isPinned ? 1 : isOutlier ? 0.92 : isNP ? 0.78 : 0.42}
                stroke={isHov || isPinned ? 'var(--ink)' : 'var(--paper)'}
                strokeWidth={isHov || isPinned ? 1.8 : 0.9}
                className="cursor-pointer transition-opacity"
                onMouseEnter={() => setHovered(p)}
                onClick={() => router.push(parkPath(p.code))}
              >
                <title>
                  {p.name}: {formatMetric(p)}
                </title>
              </circle>
            </g>
          )
        })}

        {labeled.map(({ p, tx, ty, anchor, text }) => (
          <text
            key={p.code}
            x={tx}
            y={ty}
            textAnchor={anchor}
            fontSize={9.5}
            fontWeight={600}
            fill="var(--ink)"
            style={{ paintOrder: 'stroke', stroke: 'var(--paper)', strokeWidth: 3 }}
            className="pointer-events-none select-none"
          >
            {text}
          </text>
        ))}
      </svg>

      {/* Legend */}
      <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 font-mono text-[0.7rem] text-ink-muted">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block h-2.5 w-2.5 rounded-full" style={{ background: 'var(--viz-up)' }} />
            Higher than typical
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block h-2.5 w-2.5 rounded-full" style={{ background: 'var(--viz-down)' }} />
            Lower than typical
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block h-2.5 w-2.5 rounded-full bg-band-accent" />
            National Park
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block h-2.5 w-2.5 rounded-full opacity-55" style={{ background: 'var(--viz-neutral)' }} />
            Other unit
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block h-2.5 w-2.5 border border-rule bg-paper-raised" />
            Typical range
          </span>
        </div>
        <span>{behavior.points.length > 25 ? 'Units with 3+ alerts' : 'All units'}</span>
      </div>

      {standoutList.length > 0 && (
        <div className="mt-4 border-t border-rule pt-3">
          <p className="mb-2 font-mono text-[0.7rem] text-ink-muted">
            Higher Closure &amp; Danger share than typical
          </p>
          <ul className="grid gap-x-6 text-xs sm:grid-cols-2">
            {standoutList.map((p) => (
              <li key={p.code} className="flex items-baseline justify-between gap-2 border-b border-rule/70 py-1.5">
                <Link href={parkPath(p.code)} className="truncate font-medium no-underline hover:underline">
                  {p.name}
                </Link>
                <span className="shrink-0 font-mono text-[0.7rem] text-ink-muted tabular">
                  {`${p.severeAlerts}/${p.alerts} (${Math.round(p.severeShare * 100)}%)`}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}

      <details className="mt-3 border-t border-rule pt-2 text-xs text-ink-muted">
        <summary className="font-mono text-[0.72rem] hover:text-ink">Method</summary>
        <p className="mt-1.5 max-w-2xl leading-relaxed">
          Shaded band is the 95% binomial interval around the overall Closure and Danger share at each alert count.
          Small parks with 2 of 3 severe alerts sit inside it; large parks outside it differ beyond sampling noise.
        </p>
      </details>
    </div>
  )
}
