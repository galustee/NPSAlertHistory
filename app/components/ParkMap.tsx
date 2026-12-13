'use client'

import Link from 'next/link'
import { useMemo, useState } from 'react'

/** [code, name, x, y, postedNow, newByMonth] for parks the map can place. */
export type MapPoint = [string, string, number, number, number, number[]]

const W = 975
const H = 610
const MAX_R = 18

function monthLabel(month: string): string {
  const [y, m] = month.split('-').map(Number)
  return new Date(Date.UTC(y, m - 1, 1)).toLocaleDateString('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' })
}

/**
 * Parks as circles sized by alert count (area proportional to count), over a
 * plain US outline. One scale per view, fixed across months so months can be
 * compared. The list under the map gives the same numbers as text.
 */
export default function ParkMap({ points, months }: { points: MapPoint[]; months: string[] }) {
  const [view, setView] = useState<'now' | 'month'>('now')
  const [monthIndex, setMonthIndex] = useState(Math.max(0, months.length - 1))
  const [hover, setHover] = useState<number | null>(null)

  const monthMax = useMemo(() => Math.max(1, ...points.flatMap((p) => p[5])), [points])
  const nowMax = useMemo(() => Math.max(1, ...points.map((p) => p[4])), [points])
  const max = view === 'now' ? nowMax : monthMax
  const value = (p: MapPoint) => (view === 'now' ? p[4] : p[5][monthIndex] ?? 0)
  const radius = (v: number) => Math.sqrt(v / max) * MAX_R

  const shown = points
    .map((p, i) => ({ p, i, v: value(p) }))
    .filter((d) => d.v > 0)
    .sort((a, b) => b.v - a.v)
  const total = shown.reduce((sum, d) => sum + d.v, 0)
  const unit = view === 'now' ? 'posted now' : `new in ${monthLabel(months[monthIndex])}`
  const legend = [...new Set([1, Math.round(max / 4), max])].filter((v) => v >= 1)
  const hovered = hover === null ? null : points[hover]

  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center gap-x-5 gap-y-2 text-sm">
        <div role="group" aria-label="Map view" className="inline-flex border border-rule-strong">
          {(['now', 'month'] as const).map((v) => (
            <button
              key={v}
              type="button"
              aria-pressed={view === v}
              onClick={() => setView(v)}
              className={`px-3 py-1 font-semibold ${view === v ? 'bg-ink text-paper' : 'text-ink'}`}
            >
              {v === 'now' ? 'Posted now' : 'New alerts by month'}
            </button>
          ))}
        </div>
        {view === 'month' && (
          <label className="flex items-center gap-3">
            <input
              type="range"
              min={0}
              max={months.length - 1}
              value={monthIndex}
              onChange={(e) => setMonthIndex(Number(e.target.value))}
              aria-valuetext={monthLabel(months[monthIndex])}
              className="w-48 accent-[var(--ink)]"
            />
            <span className="tabular w-32 font-semibold">{monthLabel(months[monthIndex])}</span>
          </label>
        )}
        <span className="tabular text-ink-muted">
          {total.toLocaleString('en-US')} {unit} at {shown.length} parks
        </span>
      </div>

      <div className="relative w-full" style={{ aspectRatio: `${W} / ${H}` }}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/maps/us-albers.svg" alt="" className="absolute inset-0 h-full w-full" />
        <svg
          viewBox={`0 0 ${W} ${H}`}
          className="absolute inset-0 h-full w-full"
          role="img"
          aria-label={`Map of parks, circle area by alerts ${unit}. The list below has the same numbers.`}
          onMouseLeave={() => setHover(null)}
        >
          {shown.map(({ p, i, v }) => (
            <circle
              key={p[0]}
              cx={p[2]}
              cy={p[3]}
              r={Math.max(2.5, radius(v))}
              fill="var(--ink)"
              fillOpacity={hover === i ? 0.9 : 0.55}
              stroke="var(--paper)"
              strokeWidth={1.5}
              onMouseEnter={() => setHover(i)}
            />
          ))}
        </svg>
        {hovered && (
          <div
            className={`pointer-events-none absolute z-10 -translate-y-full ${
              hovered[2] < W * 0.2 ? '-translate-x-4' : hovered[2] > W * 0.8 ? '-translate-x-[calc(100%-1rem)]' : '-translate-x-1/2'
            } whitespace-nowrap border border-rule-strong bg-paper-raised px-2 py-1 text-sm shadow-sm`}
            style={{ left: `${(hovered[2] / W) * 100}%`, top: `calc(${(hovered[3] / H) * 100}% - 12px)` }}
          >
            <span className="font-semibold">{hovered[1]}</span>{' '}
            <span className="tabular text-ink-muted">
              {value(hovered)} {unit}
            </span>
          </div>
        )}
      </div>

      <div className="mt-2 flex items-end gap-4 text-xs text-ink-muted" aria-hidden="true">
        {legend.map((v) => {
          const r = Math.max(2.5, radius(v)) * 0.75
          return (
            <span key={v} className="flex items-end gap-1.5">
              <svg width={r * 2 + 2} height={r * 2 + 2}>
                <circle cx={r + 1} cy={r + 1} r={r} fill="var(--ink)" fillOpacity={0.55} />
              </svg>
              <span className="tabular">{v}</span>
            </span>
          )
        })}
        <span>alerts</span>
      </div>

      <h3 className="mt-5 text-sm font-semibold">Most {unit}</h3>
      <ol className="mt-1 grid gap-x-8 text-sm sm:grid-cols-2">
        {shown.slice(0, 10).map(({ p, v }) => (
          <li key={p[0]} className="flex justify-between gap-3 border-b border-rule py-1">
            <Link href={`/parks/${p[0]}`} className="no-underline hover:underline">
              {p[1]}
            </Link>
            <span className="tabular text-ink-muted">{v}</span>
          </li>
        ))}
      </ol>
    </div>
  )
}
