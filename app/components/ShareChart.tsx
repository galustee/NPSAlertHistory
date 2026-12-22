'use client'

import Link from 'next/link'
import { useState } from 'react'
import { placeName } from '@/lib/park-names'
import { parkPath } from '@/lib/paths'
import { expectedShare, MIN_ALERTS, type ParkShare } from '@/lib/trends'

const W = 1216
const H = 470
const PAD = { top: 24, right: 20, bottom: 52, left: 48 }
const TICKS = [10, 15, 20, 30, 40, 50, 70, 100, 150, 200, 300, 500]
// Rounded, because the server and the browser can disagree on the last digits of a logarithm.
const round = (v: number) => Math.round(v * 10) / 10
const FILL = { above: 'var(--viz-up)', below: 'var(--viz-down)' }

/**
 * A funnel plot: each park's share of closures and danger against how many
 * alerts it has. A park outside the shaded band isn't explained by chance.
 */
export default function ShareChart({ parks, average }: { parks: ParkShare[]; average: number }) {
  const [hoverCode, setHoverCode] = useState<string | null>(null)
  const min = Math.min(...parks.map((p) => p.alerts))
  const max = Math.max(...parks.map((p) => p.alerts))
  const span = Math.max(0.1, Math.log(max * 1.1) - Math.log(min * 0.95))
  const x = (n: number) => round(PAD.left + ((Math.log(n) - Math.log(min * 0.95)) / span) * (W - PAD.left - PAD.right))
  const y = (share: number) => round(PAD.top + (1 - share) * (H - PAD.top - PAD.bottom))

  const steps = Array.from({ length: 41 }, (_, i) => Math.exp(Math.log(min * 0.95) + (span * i) / 40))
  const at = (n: number, side: 'low' | 'high') => `${x(n)},${y(expectedShare(average, n)[side])}`
  const band = `M${steps.map((n) => at(n, 'high')).join('L')}L${[...steps].reverse().map((n) => at(n, 'low')).join('L')}Z`

  const hovered = parks.find((p) => p.code === hoverCode)
  const drawn = [...parks].sort((a, b) => Number(Boolean(a.side)) - Number(Boolean(b.side)))
  const labels = placeNames(parks, x, y)

  return (
    <div>
      <p className="min-h-6" aria-live="polite">
        {hovered ? (
          <>
            <span className="font-semibold">{hovered.name}</span>, {hovered.severe} of {hovered.alerts} alerts ({Math.round(hovered.share * 100)}%)
          </>
        ) : (
          <span className="text-ink-muted">
            The average is {Math.round(average * 100)}%. A park inside the shaded band is no further from it than chance would explain. Parks with at least {MIN_ALERTS} alerts.
          </span>
        )}
      </p>
      <div className="mt-3 overflow-x-auto">
        <svg viewBox={`0 0 ${W} ${H}`} className="block w-full min-w-[44rem]" role="group" aria-label="Share of alerts that are closures or danger, by number of alerts" onMouseLeave={() => setHoverCode(null)}>
          <path d={band} fill="var(--paper-raised)" />
          {[0, 0.25, 0.5, 0.75, 1].map((v) => (
            <g key={v}>
              <line x1={PAD.left} x2={W - PAD.right} y1={y(v)} y2={y(v)} stroke={v === 0 ? 'var(--rule-strong)' : 'var(--rule)'} />
              <text x={PAD.left - 10} y={y(v) + 5} textAnchor="end" fontSize={14} fill="var(--ink-muted)">
                {v * 100}%
              </text>
            </g>
          ))}
          <line x1={PAD.left} x2={W - PAD.right} y1={y(average)} y2={y(average)} stroke="var(--ink-muted)" strokeDasharray="4 4" />
          {TICKS.filter((t) => t >= min && t <= max).map((t) => (
            <text key={t} x={x(t)} y={H - PAD.bottom + 22} textAnchor="middle" fontSize={14} fill="var(--ink-muted)">
              {t}
            </text>
          ))}
          <text x={W - PAD.right} y={H - 6} textAnchor="end" fontSize={14} fill="var(--ink-muted)">
            Alerts since January 2
          </text>
          {drawn.map((p) => (
            <Link key={p.code} href={parkPath(p.code)} aria-label={`${p.name}: ${Math.round(p.share * 100)}% of ${p.alerts}`} onFocus={() => setHoverCode(p.code)}>
              <circle
                cx={x(p.alerts)}
                cy={y(p.share)}
                r={hoverCode === p.code ? 7 : p.side ? 6 : 4.5}
                fill={p.side ? FILL[p.side] : 'var(--ink-muted)'}
                fillOpacity={p.side || hoverCode === p.code ? 1 : 0.55}
                stroke="var(--paper)"
                strokeWidth={1.5}
                onMouseEnter={() => setHoverCode(p.code)}
              />
            </Link>
          ))}
          <g pointerEvents="none" aria-hidden="true">
            {labels.map((l) => (
              <text key={l.code} x={l.x} y={l.y} textAnchor={l.anchor} fontSize={14} fontWeight={500} fill="var(--ink)" stroke="var(--paper)" strokeWidth={3.5} strokeLinejoin="round" paintOrder="stroke">
                {l.text}
              </text>
            ))}
          </g>
        </svg>
      </div>
    </div>
  )
}

/** Names for the parks outside the band, furthest out first, where they fit. */
function placeNames(parks: ParkShare[], x: (n: number) => number, y: (v: number) => number) {
  const dots = parks.map((p) => ({ code: p.code, x: x(p.alerts), y: y(p.share) }))
  const taken: { x0: number; x1: number; y0: number; y1: number }[] = []
  const out: { code: string; text: string; x: number; y: number; anchor: 'start' | 'end' }[] = []
  for (const p of parks.filter((q) => q.side)) {
    const text = placeName(p.name)
    const w = text.length * 7.6
    const cx = x(p.alerts)
    // Clear of the lines at 0% and 100%.
    const cy = y(p.share) - (p.share < 0.02 || p.share > 0.98 ? 11 : 0)
    for (const anchor of ['start', 'end'] as const) {
      const tx = anchor === 'start' ? cx + 10 : cx - 10
      const x0 = anchor === 'start' ? tx : tx - w
      const box = { x0, x1: x0 + w, y0: cy - 9, y1: cy + 9 }
      if (box.x0 < PAD.left || box.x1 > W) continue
      if (taken.some((b) => box.x0 < b.x1 && box.x1 > b.x0 && box.y0 < b.y1 && box.y1 > b.y0)) continue
      if (dots.some((d) => d.code !== p.code && d.x > box.x0 - 4 && d.x < box.x1 + 4 && d.y > box.y0 && d.y < box.y1)) continue
      taken.push(box)
      out.push({ code: p.code, text, x: tx, y: cy + 5, anchor })
      break
    }
  }
  return out
}
