'use client'

import Link from 'next/link'
import { useMemo, useState } from 'react'
import CategoryBadge from '@/app/components/CategoryBadge'
import { CATEGORY_ORDER, type CategoryKey } from '@/lib/categories'
import type { ActiveAgePoint, ActiveAgeSummary } from '@/lib/data-science'
import { alertPath, parkPath } from '@/lib/paths'
import { formatInstantDay } from '@/lib/time'

const fmt = (n: number) => n.toLocaleString('en-US')

const W = 760
const H = 260
const PAD = { top: 20, right: 20, bottom: 38, left: 68 }
const INNER_W = W - PAD.left - PAD.right
const INNER_H = H - PAD.top - PAD.bottom

const LANE_LABEL: Record<CategoryKey, string> = {
  closure: 'Closure',
  danger: 'Danger',
  caution: 'Caution',
  info: 'Info',
  other: 'Other',
}

/** Deterministic pseudo-jitter from alert id so dots never dance on re-render. */
function hashJitter(seed: string): number {
  let h = 2166136261
  for (let i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  return ((h >>> 0) / 0xffffffff) * 2 - 1
}

/**
 * Active alert age dot-strip / beeswarm:
 * - Toggle between Days since posted (true age) vs Days since last edit (staleness).
 * - Visually isolates pre-Jan-2 left-censored alerts with a hollow ring.
 * - Replaces the flat stacked bar + red-green age ramp with honest position encoding.
 */
export default function ActiveAgeBeeswarm({ summary }: { summary: ActiveAgeSummary }) {
  const [metric, setMetric] = useState<'daysUnchanged' | 'daysLive'>('daysUnchanged')
  const [hovered, setHovered] = useState<ActiveAgePoint | null>(null)
  const [filterCat, setFilterCat] = useState<CategoryKey | 'all'>('all')

  const lanes = useMemo(() => [...CATEGORY_ORDER], [])
  const maxVal = Math.max(
    30,
    metric === 'daysLive' ? summary.maxDaysLive : summary.maxDaysUnchanged
  )

  const xPos = (days: number) => PAD.left + (Math.min(days, maxVal) / maxVal) * INNER_W
  const laneY = (cat: CategoryKey) => {
    const idx = lanes.indexOf(cat)
    const step = INNER_H / lanes.length
    return PAD.top + (idx < 0 ? lanes.length - 1 : idx) * step + step / 2
  }

  const xTicks = useMemo(() => {
    const base = [0, 30, 90, 180, 270, 365]
    return [...new Set([...base.filter((t) => t <= maxVal), maxVal])].sort((a, b) => a - b)
  }, [maxVal])

  const shownPoints = useMemo(
    () =>
      summary.points.filter((p) =>
        filterCat === 'all' ? p.category !== 'other' : p.category === filterCat
      ),
    [summary.points, filterCat]
  )

  const oldestSample = useMemo(() => {
    return [...shownPoints]
      .sort((a, b) => b[metric] - a[metric])
      .slice(0, 8)
  }, [shownPoints, metric])

  const medianVal = metric === 'daysLive' ? summary.medianDaysLive : summary.medianDaysUnchanged
  const stale180Count = useMemo(
    () => shownPoints.filter((p) => p[metric] >= 180).length,
    [shownPoints, metric]
  )

  if (summary.points.length === 0) {
    return (
      <div className="border border-rule bg-surface p-5 text-sm text-ink-muted">
        No active alerts currently recorded.
      </div>
    )
  }

  return (
    <div className="border border-rule bg-surface p-4 sm:p-5">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="min-h-5 font-mono text-xs tabular" aria-live="polite">
          {hovered ? (
            <span className="flex flex-wrap items-center gap-x-2 text-ink">
              <strong className="font-sans font-semibold">{hovered.title}</strong>
              <span className="text-ink-muted">{hovered.parkName}</span>
              <span aria-hidden="true" className="text-ink-muted">·</span>
              <span>{fmt(hovered[metric])}d</span>
              {hovered.preRecord && <span className="text-ink-muted">(live pre-Jan-2)</span>}
            </span>
          ) : (
            <span className="text-ink-muted">
              {fmt(shownPoints.length)} active · median {fmt(medianVal)}d · {fmt(stale180Count)} at 180+d ·{' '}
              {fmt(summary.preRecordCount)} pre-Jan-2
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div role="group" aria-label="Age metric" className="inline-flex border border-rule bg-paper text-xs">
            <button
              type="button"
              aria-pressed={metric === 'daysUnchanged'}
              onClick={() => setMetric('daysUnchanged')}
              className={`cursor-pointer px-2.5 py-1 font-medium transition-colors ${
                metric === 'daysUnchanged' ? 'bg-band text-band-ink' : 'text-ink-muted hover:text-ink'
              }`}
            >
              Since last edit
            </button>
            <button
              type="button"
              aria-pressed={metric === 'daysLive'}
              onClick={() => setMetric('daysLive')}
              className={`cursor-pointer border-l border-rule px-2.5 py-1 font-medium transition-colors ${
                metric === 'daysLive' ? 'bg-band text-band-ink' : 'text-ink-muted hover:text-ink'
              }`}
            >
              Since posted
            </button>
          </div>
        </div>
      </div>

      {/* Category filter strip */}
      <div role="group" aria-label="Filter age dots by category" className="mb-2 flex flex-wrap gap-1.5 text-[0.72rem]">
        <button
          type="button"
          aria-pressed={filterCat === 'all'}
          onClick={() => setFilterCat('all')}
          className={`cursor-pointer border px-2 py-0.5 font-medium transition-colors ${
            filterCat === 'all' ? 'border-band bg-band text-band-ink' : 'border-rule bg-paper text-ink-muted hover:text-ink'
          }`}
        >
          All
        </button>
        {lanes.map((k) => (
          <button
            key={k}
            type="button"
            aria-pressed={filterCat === k}
            onClick={() => setFilterCat((prev) => (prev === k ? 'all' : k))}
            className={`inline-flex cursor-pointer items-center gap-1.5 border px-2 py-0.5 font-medium transition-colors ${
              filterCat === k ? 'border-rule-strong bg-paper-raised text-ink' : 'border-rule bg-paper text-ink-muted hover:text-ink'
            }`}
          >
            <span className="h-2 w-2 shrink-0" style={{ background: `var(--cat-${k})` }} aria-hidden="true" />
            {LANE_LABEL[k]}
          </button>
        ))}
      </div>

      <svg
        viewBox={`0 0 ${W} ${H}`}
        className="block h-auto w-full"
        role="img"
        aria-label={`Dot strip showing ${shownPoints.length} active alerts plotted by ${metric === 'daysLive' ? 'days since posted' : 'days since last edit'}, separated by category.`}
        onMouseLeave={() => setHovered(null)}
      >
        {/* 180-day stale threshold line */}
        {maxVal >= 180 && (
          <g>
            <rect
              x={xPos(180)}
              y={PAD.top}
              width={Math.max(0, W - PAD.right - xPos(180))}
              height={INNER_H}
              fill="var(--paper-raised)"
              fillOpacity={0.55}
            />
            <line
              x1={xPos(180)}
              x2={xPos(180)}
              y1={PAD.top}
              y2={H - PAD.bottom}
              stroke="var(--ink-muted)"
              strokeDasharray="3 3"
              strokeWidth={1}
            />
            <text x={xPos(180) + 4} y={PAD.top + 10} fontSize={9} fill="var(--ink-muted)">
              180+ d
            </text>
          </g>
        )}

        {/* Lane horizontal rules */}
        {lanes.map((cat) => {
          const cy = laneY(cat)
          return (
            <g key={cat}>
              <line x1={PAD.left} x2={W - PAD.right} y1={cy} y2={cy} stroke="var(--rule)" strokeWidth={0.8} strokeOpacity={0.6} />
              <text x={PAD.left - 8} y={cy + 3.5} textAnchor="end" fontSize={10.5} fill="var(--ink-muted)">
                {LANE_LABEL[cat]}
              </text>
            </g>
          )
        })}

        {/* Median line */}
        <line
          x1={xPos(medianVal)}
          x2={xPos(medianVal)}
          y1={PAD.top}
          y2={H - PAD.bottom}
          stroke="var(--rule-strong)"
          strokeWidth={1}
          strokeDasharray="2 3"
          strokeOpacity={0.6}
        />

        {/* X ticks */}
        {xTicks.map((t) => (
          <g key={t}>
            <line x1={xPos(t)} x2={xPos(t)} y1={H - PAD.bottom} y2={H - PAD.bottom + 4} stroke="var(--rule-strong)" strokeWidth={1} />
            <text x={xPos(t)} y={H - PAD.bottom + 16} textAnchor="middle" fontSize={10} fill="var(--ink-muted)">
              {t}d
            </text>
          </g>
        ))}

        <line x1={PAD.left} x2={W - PAD.right} y1={H - PAD.bottom} y2={H - PAD.bottom} stroke="var(--rule-strong)" strokeWidth={1} />
        <text x={PAD.left + INNER_W / 2} y={H - 5} textAnchor="middle" fontSize={10} fill="var(--ink-muted)">
          {metric === 'daysLive' ? 'Days since first posted' : 'Days since last recorded wording change'}
        </text>

        {/* Jittered active alert dots */}
        {shownPoints.map((p) => {
          const cx = xPos(p[metric])
          const cy = laneY(p.category) + hashJitter(p.parkCode + p.npsAlertId) * 16
          const isHov = hovered?.parkCode === p.parkCode && hovered?.npsAlertId === p.npsAlertId
          const color = `var(--cat-${p.category})`
          return (
            <circle
              key={p.parkCode + p.npsAlertId}
              cx={cx}
              cy={cy}
              r={isHov ? 5.5 : 3.2}
              fill={p.preRecord ? 'var(--surface)' : color}
              fillOpacity={isHov ? 1 : p.preRecord ? 0.9 : 0.72}
              stroke={p.preRecord ? color : isHov ? 'var(--ink)' : 'var(--surface)'}
              strokeWidth={p.preRecord ? 1.5 : isHov ? 1.5 : 0.6}
              className="cursor-pointer"
              onMouseEnter={() => setHovered(p)}
            >
              <title>
                {p.title} ({p.parkName}): {p[metric]}d{p.preRecord ? ' · live before Jan 2' : ''}
              </title>
            </circle>
          )
        })}
      </svg>

      <div className="mt-2 flex flex-wrap items-center justify-between gap-2 font-mono text-[0.7rem] text-ink-muted">
        <span className="inline-flex flex-wrap items-center gap-x-4 gap-y-1">
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block h-2.5 w-2.5 rounded-full bg-chart" aria-hidden="true" />
            First seen in 2026+
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block h-2.5 w-2.5 rounded-full border-2 border-chart bg-surface" aria-hidden="true" />
            Already live before Jan 2 (left-censored)
          </span>
        </span>
        <span>Dashed vertical: median ({medianVal}d)</span>
      </div>

      {/* Inspectable oldest alerts list */}
      {oldestSample.length > 0 && (
        <div className="mt-4 border-t border-rule pt-3">
          <p className="mb-2 font-mono text-[0.7rem] uppercase tracking-wide text-ink-muted">
            Oldest active ({metric === 'daysLive' ? 'since posted' : 'unchanged'})
          </p>
          <ul className="divide-y divide-rule border border-rule bg-paper/35 text-sm">
            {oldestSample.map((a) => (
              <li
                key={a.parkCode + a.npsAlertId}
                className="flex flex-col gap-1 px-3 py-2 sm:flex-row sm:items-baseline sm:justify-between sm:gap-x-4"
              >
                <div className="min-w-0 sm:flex-1">
                  <span className="mr-2 inline-block align-baseline">
                    <CategoryBadge category={a.category === 'info' ? 'Information' : a.category === 'closure' ? 'Park Closure' : a.category} />
                  </span>
                  <Link href={alertPath(a.parkCode, a.npsAlertId, a.title)} className="font-medium no-underline hover:underline">
                    {a.title}
                  </Link>
                  <span className="ml-2 text-xs text-ink-muted">
                    <Link href={parkPath(a.parkCode)} className="text-ink-muted no-underline hover:text-ink hover:underline">
                      {a.parkName}
                    </Link>
                  </span>
                </div>
                <span className="shrink-0 font-mono text-xs text-ink-muted tabular">
                  {fmt(a[metric])}d{a.preRecord ? '+' : ''} · {formatInstantDay(metric === 'daysLive' ? a.firstSeenAt : a.latestSeenAt)}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  )
}
