'use client'

import Link from 'next/link'
import { useMemo, useState } from 'react'
import MapTooltip from '@/app/components/MapTooltip'
import { placeLabels } from '@/lib/map-labels'
import { parkPath } from '@/lib/paths'
import { peakMonth } from '@/lib/trends'

export interface TopicPark {
  code: string
  name: string
  total: number
  byMonth: number[]
  x: number | null
  y: number | null
}

export interface Topic {
  label: string
  search: string
  total: number
  byMonth: number[]
  parks: TopicPark[]
}

const W = 975
const H = 610
const LABEL_SIZE = 16.5

function monthName(ym: string, month: 'short' | 'long' = 'short') {
  return new Date(ym + '-15T12:00:00Z').toLocaleDateString('en-US', { month, timeZone: 'UTC' })
}

/** Topics by month as a table; the row or cell picked in it is mapped underneath. */
export default function TopicExplorer({ topics, months }: { topics: Topic[]; months: string[] }) {
  const rows = useMemo(
    () => topics.filter((t) => t.total >= 5).sort((a, b) => (peakMonth(a.byMonth) ?? 12) - (peakMonth(b.byMonth) ?? 12)),
    [topics]
  )
  const [label, setLabel] = useState(() => [...rows].sort((a, b) => b.total - a.total)[0]?.label ?? '')
  const [month, setMonth] = useState<number | null>(null)
  const [hoverCode, setHoverCode] = useState<string | null>(null)
  const topic = rows.find((t) => t.label === label)
  if (!topic) return null

  const parks = topic.parks
    .map((p) => ({ ...p, count: month === null ? p.total : (p.byMonth[month] ?? 0) }))
    .filter((p) => p.count > 0)
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name))
  const mapped = parks.filter((p): p is typeof p & { x: number; y: number } => p.x !== null && p.y !== null)
  const max = Math.max(1, ...parks.map((p) => p.count))
  const radius = (v: number) => Math.max(3, Math.sqrt(v / max) * 13.5)
  const view = { x: 0, y: 0, w: W, h: H }
  const hovered = mapped.find((p) => p.code === hoverCode)
  const count = month === null ? topic.total : topic.byMonth[month]

  const pick = (next: string, m: number | null) => {
    setLabel(next)
    setMonth(m)
    setHoverCode(null)
  }

  return (
    <div>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[44rem] border-separate border-spacing-0.5">
          <thead>
            <tr className="text-sm text-ink-muted">
              <th scope="col" className="sr-only">
                Topic
              </th>
              {months.map((m) => (
                <th key={m} scope="col" className="w-[6.4%] pb-1 text-center font-normal">
                  {monthName(m)}
                </th>
              ))}
              <th scope="col" className="pb-1 pl-4 text-right font-normal">
                Total
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((t) => {
              const on = t.label === topic.label
              const peak = Math.max(1, ...t.byMonth)
              return (
                <tr key={t.label}>
                  <th scope="row" className="whitespace-nowrap pr-4 text-left font-normal">
                    <button
                      type="button"
                      aria-pressed={on}
                      onClick={() => pick(t.label, null)}
                      className={`cursor-pointer border-b-2 leading-snug hover:text-ink ${on ? 'border-band-accent font-semibold' : 'border-transparent'}`}
                    >
                      {t.label}
                    </button>
                  </th>
                  {t.byMonth.map((v, i) => {
                    const share = v / peak
                    const chosen = on && month === i
                    return (
                      <td key={months[i]} className="p-0">
                        <button
                          type="button"
                          disabled={v === 0}
                          aria-pressed={chosen}
                          aria-label={`${t.label}, ${monthName(months[i], 'long')}: ${v}`}
                          onClick={() => pick(t.label, chosen ? null : i)}
                          className={`block h-8 w-full text-sm enabled:cursor-pointer enabled:hover:outline-2 enabled:hover:outline-band-accent ${
                            chosen ? 'font-semibold outline-2 outline-band-accent' : ''
                          }`}
                          style={{
                            background: v > 0 ? `color-mix(in oklab, var(--chart) ${Math.round(10 + share * 90)}%, var(--paper))` : 'var(--surface)',
                            color: share > 0.6 ? 'var(--chart-ink)' : 'var(--ink)',
                          }}
                        >
                          {v > 0 && v}
                        </button>
                      </td>
                    )
                  })}
                  <td className="pl-4 text-right">{t.total}</td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
      <p className="mt-2 text-sm text-ink-muted">Shaded against each topic’s own busiest month.</p>

      <div className="mt-8 grid gap-x-12 gap-y-8 lg:grid-cols-[1.75fr_1fr] lg:items-start">
        <div>
          <h3 className="text-lg font-semibold leading-tight" aria-live="polite">
            {topic.label}
            {month !== null && ` in ${monthName(months[month], 'long')}`}
          </h3>
          <p className="mt-1 text-ink-muted">
            {count} {count === 1 ? 'alert' : 'alerts'} at {parks.length} {parks.length === 1 ? 'park' : 'parks'}.{' '}
            <Link href={`/search?q=${encodeURIComponent(topic.search)}${month === null ? '' : `&month=${months[month]}`}`}>Read them</Link>
          </p>
          <div className="relative mt-3">
            <svg viewBox={`0 0 ${W} ${H}`} className="block w-full overflow-visible" role="img" aria-label={`Map of parks with ${topic.label.toLowerCase()} alerts.`} onMouseLeave={() => setHoverCode(null)}>
              <image href="/maps/us-albers.svg" x={0} y={0} width={W} height={H} />
              {mapped.map((p) => (
                <Link key={p.code} href={parkPath(p.code)} tabIndex={-1}>
                  <circle
                    cx={p.x}
                    cy={p.y}
                    r={radius(p.count)}
                    fill="var(--chart)"
                    stroke={hoverCode === p.code ? 'var(--band-accent)' : 'var(--paper)'}
                    strokeWidth={hoverCode === p.code ? 3 : 1.2}
                    onMouseEnter={() => setHoverCode(p.code)}
                  />
                </Link>
              ))}
              <g className="hidden sm:inline" pointerEvents="none" aria-hidden="true">
                {placeLabels(mapped, view, radius, LABEL_SIZE, 6).map((l) => (
                  <text
                    key={l.code}
                    x={l.x}
                    y={l.y}
                    textAnchor={l.anchor}
                    fontSize={LABEL_SIZE}
                    fontWeight={500}
                    fill="var(--ink)"
                    stroke="var(--map-halo)"
                    strokeWidth={3.5}
                    strokeLinejoin="round"
                    paintOrder="stroke"
                  >
                    {l.text}
                  </text>
                ))}
              </g>
            </svg>
            {hovered && <MapTooltip park={hovered} view={view} />}
          </div>
        </div>

        <div>
          <h3 className="border-b border-rule-strong pb-2 text-lg font-semibold leading-tight">Most of them</h3>
          <ol className="divide-y divide-rule border-b border-rule">
            {parks.slice(0, 10).map((p) => (
              <li key={p.code} className="grid grid-cols-[1fr_5rem_2rem] items-center gap-3 py-2">
                <Link href={parkPath(p.code)} className="truncate no-underline hover:underline">
                  {p.name}
                </Link>
                <span className="h-2.5" aria-hidden="true">
                  <span className="block h-full bg-chart" style={{ width: `${(p.count / max) * 100}%` }} />
                </span>
                <span className="text-right">{p.count}</span>
              </li>
            ))}
          </ol>
        </div>
      </div>
    </div>
  )
}
