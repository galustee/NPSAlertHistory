'use client'

import { useState } from 'react'
import type { CategoryKey } from '@/lib/categories'

/** [code, name, x, y, postedNow, worst category] for parks the map can place. */
export type MapPoint = [string, string, number, number, number, CategoryKey]

const W = 975
const H = 610
const MAX_R = 15

const NAMES: Record<CategoryKey, string> = {
  closure: 'Park Closure',
  danger: 'Danger',
  caution: 'Caution',
  info: 'Information',
  other: 'Other',
}

/** A mark whose shape matches the category glyph (■ ▲ ◆ ●), so colour is never the only cue. */
function Mark({ kind, x, y, r, ...rest }: { kind: CategoryKey; x: number; y: number; r: number } & React.SVGProps<SVGPathElement>) {
  let d: string
  if (kind === 'closure') d = `M${x - r * 0.89},${y - r * 0.89}h${r * 1.78}v${r * 1.78}h${-r * 1.78}z`
  else if (kind === 'danger') d = `M${x},${y - r * 1.2}L${x + r * 1.1},${y + r * 0.75}H${x - r * 1.1}z`
  else if (kind === 'caution') d = `M${x},${y - r * 1.25}L${x + r * 1.25},${y}L${x},${y + r * 1.25}L${x - r * 1.25},${y}z`
  else d = `M${x - r},${y}a${r},${r} 0 1,0 ${r * 2},0a${r},${r} 0 1,0 ${-r * 2},0`
  return <path d={d} {...rest} />
}

/**
 * Parks with alerts posted now. Mark area is proportional to the number of
 * alerts; shape and colour give the most severe category posted. Each mark
 * links to its park.
 */
export default function ParkMap({ points }: { points: MapPoint[] }) {
  const [hover, setHover] = useState<number | null>(null)
  const max = Math.max(1, ...points.map((p) => p[4]))
  const radius = (v: number) => Math.max(3, Math.sqrt(v / max) * MAX_R)
  const order = points.map((p, i) => i).sort((a, b) => points[b][4] - points[a][4])
  const hovered = hover === null ? null : points[hover]
  const sizes = [...new Set([1, Math.round(max / 3), max])].filter((v) => v >= 1)

  return (
    <div>
      <div className="relative w-full" style={{ aspectRatio: `${W} / ${H}` }}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/maps/us-albers.svg" alt="" className="absolute inset-0 h-full w-full" />
        <svg viewBox={`0 0 ${W} ${H}`} className="absolute inset-0 h-full w-full" aria-hidden="true" onMouseLeave={() => setHover(null)}>
          {order.map((i) => {
            const p = points[i]
            return (
              <a key={p[0]} href={`/parks/${p[0]}`} tabIndex={-1} onMouseEnter={() => setHover(i)}>
                <Mark
                  kind={p[5]}
                  x={p[2]}
                  y={p[3]}
                  r={radius(p[4])}
                  fill={`var(--cat-${p[5]})`}
                  fillOpacity={hover === i ? 1 : 0.85}
                  stroke="var(--surface)"
                  strokeWidth={1.5}
                />
              </a>
            )
          })}
        </svg>
        {hovered && (
          <div
            className={`pointer-events-none absolute z-10 -translate-y-full whitespace-nowrap border border-rule-strong bg-surface px-2.5 py-1 text-sm shadow-sm ${
              hovered[2] < W * 0.2 ? '-translate-x-4' : hovered[2] > W * 0.8 ? '-translate-x-[calc(100%-1rem)]' : '-translate-x-1/2'
            }`}
            style={{ left: `${(hovered[2] / W) * 100}%`, top: `calc(${(hovered[3] / H) * 100}% - 14px)` }}
          >
            <span className="font-semibold">{hovered[1]}</span>{' '}
            <span className="tabular text-ink-muted">
              {hovered[4]} posted, most severe: {NAMES[hovered[5]]}
            </span>
          </div>
        )}
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-2 text-sm text-ink-muted" aria-hidden="true">
        {(['closure', 'danger', 'caution', 'info'] as const).map((k) => (
          <span key={k} className="flex items-center gap-1.5">
            <svg width={16} height={16}>
              <Mark kind={k} x={8} y={8} r={5.5} fill={`var(--cat-${k})`} />
            </svg>
            {NAMES[k]}
          </span>
        ))}
        <span className="flex items-end gap-2">
          {sizes.map((v) => {
            const r = radius(v)
            return (
              <span key={v} className="flex items-end gap-1">
                <svg width={r * 2 + 2} height={r * 2 + 2}>
                  <circle cx={r + 1} cy={r + 1} r={r} fill="none" stroke="var(--ink-muted)" />
                </svg>
                <span className="tabular">{v}</span>
              </span>
            )
          })}
          <span>alerts</span>
        </span>
      </div>
    </div>
  )
}
