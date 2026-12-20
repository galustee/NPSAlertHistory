'use client'

import Link from 'next/link'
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

type YMetric = 'severeShare' | 'versionsPerAlert' | 'staleActiveShare'

const Y_LABEL: Record<YMetric, string> = {
  severeShare: 'Share that are Closures or Danger',
  versionsPerAlert: 'Average versions per alert',
  staleActiveShare: 'Active alerts untouched 6+ months',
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
 * Clean park comparison scatterplot with horizontal axis labels, muted
 * typical-range band (95% binomial interval for alert count), width-aware
 * label collision avoidance, "Find park" pinning, and standout-parks strip.
 */
export default function ParkBehaviorChart({ behavior }: { behavior: ParkBehaviorSummary }) {
  const router = useRouter()
  const filter = useTrendsFilter()
  const [scope, setScope] = useState<'all' | 'np'>('all')
  const [yMetric, setYMetric] = useState<YMetric>('severeShare')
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

  const funnelPath = useMemo(() => {
    if (yMetric !== 'severeShare' || funnel.bounds.length < 2) return null
    const upper = funnel.bounds.map((b, i) => `${i === 0 ? 'M' : 'L'}${xPos(b.n).toFixed(1)},${yPos(b.high).toFixed(1)}`)
    const lower = [...funnel.bounds]
      .reverse()
      .map((b) => `L${xPos(b.n).toFixed(1)},${yPos(b.low).toFixed(1)}`)
    return `${upper.join(' ')} ${lower.join(' ')} Z`
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [yMetric, funnel, minX, maxX])

  // Draw muted points first, notable points on top.
  const drawOrder = useMemo(() => {
    return [...points].sort((a, b) => {
      const rank = (p: ParkBehaviorPoint) => {
        if (yMetric === 'severeShare' && funnel.statusByCode[p.code] !== 'within') return 2
        if (isNationalPark(p)) return 1
        return 0
      }
      return rank(a) - rank(b)
    })
  }, [points, yMetric, funnel])

  // Width-aware collision check so park labels never overlap on dense production data.
  const labeled = useMemo(() => {
    const scored = [...points].sort((a, b) => {
      const pinA = pinnedCode && a.code === pinnedCode ? 100 : 0
      const pinB = pinnedCode && b.code === pinnedCode ? 100 : 0
      const outA = yMetric === 'severeShare' && funnel.statusByCode[a.code] !== 'within' ? 2.2 : 0
      const outB = yMetric === 'severeShare' && funnel.statusByCode[b.code] !== 'within' ? 2.2 : 0
      const boostA = isNationalPark(a) ? 0.9 : 0
      const boostB = isNationalPark(b) ? 0.9 : 0
      const sA = pinA + Math.log10(a.alerts + 1) * 1.4 + (yValue(a) / Math.max(0.1, yDomainMax)) * 1.1 + boostA + outA
      const sB = pinB + Math.log10(b.alerts + 1) * 1.4 + (yValue(b) / Math.max(0.1, yDomainMax)) * 1.1 + boostB + outB
      return sB - sA
    })
    const boxes: { x0: number; x1: number; y0: number; y1: number }[] = []
    const chosen: { p: ParkBehaviorPoint; cx: number; cy: number; tx: number; ty: number; anchor: 'start' | 'end'; text: string }[] = []

    for (const p of scored) {
      if (chosen.length >= 8) break
      const cx = xPos(p.alerts)
      const cy = yPos(yValue(p))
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
  }, [points, minX, maxX, yMetric, funnel, yDomainMax, pinnedCode])

  const standoutList = useMemo(() => {
    if (yMetric === 'severeShare') {
      return [...points]
        .filter((p) => funnel.statusByCode[p.code] === 'above')
        .sort((a, b) => b.severeAlerts - a.severeAlerts || b.severeShare - a.severeShare)
        .slice(0, 6)
    }
    if (yMetric === 'versionsPerAlert') {
      return [...points]
        .sort((a, b) => b.versionsPerAlert - a.versionsPerAlert || b.versions - a.versions)
        .slice(0, 6)
    }
    return [...points]
      .filter((p) => p.active > 0)
      .sort((a, b) => b.staleActiveShare - a.staleActiveShare || b.active - a.active)
      .slice(0, 6)
  }, [points, yMetric, funnel])

  const formatMetric = (p: ParkBehaviorPoint) => {
    if (yMetric === 'severeShare') return `${fmt(p.severeAlerts)} of ${fmt(p.alerts)} severe (${Math.round(p.severeShare * 100)}%)`
    if (yMetric === 'versionsPerAlert') return `${p.versionsPerAlert.toFixed(1)} versions/alert (${fmt(p.versions)} total)`
    return `${Math.round(p.staleActiveShare * 100)}% untouched 6+ mo`
  }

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
              {yMetric === 'severeShare'
                ? `${fmt(points.length)} parks · avg ${Math.round(funnel.meanShare * 100)}% closure/danger · ${aboveCount} above 95% band`
                : `${fmt(points.length)} parks · median ${yMetric === 'versionsPerAlert' ? medVal.toFixed(1) : `${Math.round(medVal * 100)}%`}`}
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div role="group" aria-label="Comparison metric" className="inline-flex border border-rule bg-surface text-xs">
            {(
              [
                ['severeShare', 'Closure/Danger %'],
                ['versionsPerAlert', 'Edits per alert'],
                ['staleActiveShare', 'Untouched 6+ mo'],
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
            {yMetric === 'severeShare' && (
              <span className="text-ink-muted">(avg {Math.round(funnel.meanShare * 100)}%)</span>
            )}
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
        aria-label={`Scatterplot of ${points.length} NPS units comparing total alerts recorded (log scale) against ${Y_LABEL[yMetric]}.`}
        onMouseLeave={() => setHovered(null)}
      >
        {/* Horizontal Y-axis title at top-left (no rotated text) */}
        <text x={PAD.left} y={PAD.top - 12} fontSize={10} fontWeight={600} fill="var(--ink-muted)">
          {Y_LABEL[yMetric]}
        </text>

        {yTicks.map((t) => {
          const y = yPos(t)
          return (
            <g key={t}>
              <line x1={PAD.left} x2={W - PAD.right} y1={y} y2={y} stroke="var(--rule)" strokeWidth={0.75} strokeOpacity={0.5} />
              <text x={PAD.left - 8} y={y + 3.5} textAnchor="end" fontSize={10} fill="var(--ink-muted)">
                {yMetric === 'versionsPerAlert' ? t : `${Math.round(t * 100)}%`}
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

        {yMetric !== 'severeShare' && (
          <line
            x1={PAD.left}
            x2={W - PAD.right}
            y1={yPos(medVal)}
            y2={yPos(medVal)}
            stroke="var(--ink-muted)"
            strokeWidth={1}
            strokeDasharray="4 4"
            strokeOpacity={0.7}
          />
        )}

        <line x1={PAD.left} x2={W - PAD.right} y1={H - PAD.bottom} y2={H - PAD.bottom} stroke="var(--rule-strong)" strokeWidth={1} />
        <text x={PAD.left + innerW / 2} y={H - 8} textAnchor="middle" fontSize={10} fill="var(--ink-muted)">
          Total alerts recorded (log scale)
        </text>

        {drawOrder.map((p) => {
          const cx = xPos(p.alerts)
          const cy = yPos(yValue(p))
          const isNP = isNationalPark(p)
          const isHov = hovered?.code === p.code
          const isPinned = pinnedCode === p.code
          const status = funnel.statusByCode[p.code]
          const isOutlier = yMetric === 'severeShare' && status !== 'within'
          const r = isHov || isPinned ? 6.2 : isOutlier ? 4.6 : isNP ? 4.2 : 3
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
                fillOpacity={isHov || isPinned ? 1 : isOutlier ? 0.92 : isNP ? 0.72 : 0.28}
                stroke={isHov || isPinned ? 'var(--ink)' : 'var(--paper)'}
                strokeWidth={isHov || isPinned ? 1.8 : 0.8}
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
          {yMetric === 'severeShare' ? (
            <>
              <span className="inline-flex items-center gap-1.5">
                <span className="inline-block h-2.5 w-2.5 rounded-full" style={{ background: 'var(--viz-up)' }} />
                Above 95%
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="inline-block h-2.5 w-2.5 rounded-full" style={{ background: 'var(--viz-down)' }} />
                Below 95%
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="inline-block h-2.5 w-2.5 rounded-full bg-band-accent" />
                National Park
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="inline-block h-2.5 w-2.5 border border-rule bg-paper-raised" />
                95% band
              </span>
            </>
          ) : (
            <>
              <span className="inline-flex items-center gap-1.5">
                <span className="inline-block h-2.5 w-2.5 rounded-full bg-band-accent" />
                National Park
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="inline-block h-2.5 w-2.5 rounded-full bg-chart opacity-70" />
                Other NPS unit
              </span>
            </>
          )}
        </div>
        <span>{behavior.points.length > 25 ? 'Units with 3+ alerts' : 'All units'}</span>
      </div>

      {standoutList.length > 0 && (
        <div className="mt-4 border-t border-rule pt-3">
          <p className="mb-2 font-mono text-[0.7rem] text-ink-muted">
            {yMetric === 'severeShare'
              ? 'Above 95% Closure & Danger band'
              : yMetric === 'versionsPerAlert'
                ? 'Most versions per alert'
                : 'Highest share unchanged 6+ months'}
          </p>
          <ul className="grid gap-x-6 text-xs sm:grid-cols-2">
            {standoutList.map((p) => (
              <li key={p.code} className="flex items-baseline justify-between gap-2 border-b border-rule/70 py-1.5">
                <Link href={parkPath(p.code)} className="truncate font-medium no-underline hover:underline">
                  {p.name}
                </Link>
                <span className="shrink-0 font-mono text-[0.7rem] text-ink-muted tabular">
                  {yMetric === 'severeShare'
                    ? `${p.severeAlerts}/${p.alerts} (${Math.round(p.severeShare * 100)}%)`
                    : yMetric === 'versionsPerAlert'
                      ? `${p.versionsPerAlert.toFixed(1)}×`
                      : `${Math.round(p.staleActiveShare * 100)}%`}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {yMetric === 'severeShare' && (
        <details className="mt-3 border-t border-rule pt-2 text-xs text-ink-muted">
          <summary className="font-mono text-[0.72rem] hover:text-ink">Method</summary>
          <p className="mt-1.5 max-w-2xl leading-relaxed">
            Shaded band is the 95% binomial interval around the overall Closure and Danger share at each alert count.
            Small parks with 2 of 3 severe alerts sit inside it; large parks outside it differ beyond sampling noise.
          </p>
        </details>
      )}
    </div>
  )
}
