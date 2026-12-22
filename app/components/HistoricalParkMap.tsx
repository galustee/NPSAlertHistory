'use client'

import Link from 'next/link'
import { useEffect, useMemo, useState } from 'react'
import MapTooltip from '@/app/components/MapTooltip'
import Segmented from '@/app/components/Segmented'
import type { CategoryKey } from '@/lib/categories'
import { placeLabels } from '@/lib/map-labels'
import { placeName } from '@/lib/park-names'
import { parkPath } from '@/lib/paths'

export type MapWindowKey = 'now' | 'd30' | 'm6' | 'yr1'
export type MapCategoryFilter = CategoryKey | 'all' | 'severe'
export type CatQuad = [number, number, number, number]

export interface MapAlertItem {
  id: string
  title: string
  category: CategoryKey
  /** Day it was posted (YYYY-MM-DD). */
  day: string
}

export interface HistoricalMapParkItem {
  code: string
  name: string
  x: number | null
  y: number | null
  states?: string
  systemWide?: boolean
  isNationalPark?: boolean
  windows: Record<MapWindowKey, CatQuad>
  byMonth: CatQuad[]
  nowAlerts: MapAlertItem[]
  histAlerts: MapAlertItem[]
}

const W = 975
const H = 610
const MAX_R = 13.5
const LABEL_SIZE = 16.5
/** The crowded corner from Virginia to New Jersey, which the map can zoom into. */
const MID = { x: 785, y: 195, w: 105, h: 110 }
const fmt = (n: number) => n.toLocaleString('en-US')

const DRAW_RANK: Record<CategoryKey, number> = { other: -1, info: 0, caution: 1, closure: 2, danger: 3 }

function monthName(ym: string, style: 'short' | 'long' = 'short'): string {
  return new Date(ym + '-15T12:00:00Z').toLocaleDateString('en-US', { month: style, timeZone: 'UTC' })
}

function yearRange(months: string[]): string {
  const first = months[0]?.slice(0, 4) ?? ''
  const last = months[months.length - 1]?.slice(0, 4) ?? ''
  return first === last ? first : `${first} to ${last}`
}

/** "posted now", "posted in March": the time part of the map's heading. */
export function slicePhrase(win: MapWindowKey, month: string | null, months: string[]): string {
  if (month) return `posted in ${monthName(month, 'long')}`
  if (win === 'now') return 'posted now'
  if (win === 'd30') return 'posted in the last 30 days'
  if (win === 'm6') return 'posted in the last 6 months'
  return `posted in ${yearRange(months)}`
}

export function quadForSlice(p: HistoricalMapParkItem, win: MapWindowKey, monthIdx: number | null): CatQuad {
  if (monthIdx !== null) return p.byMonth[monthIdx] ?? [0, 0, 0, 0]
  return p.windows[win]
}

export function countFromQuad(q: CatQuad, cat: MapCategoryFilter): number {
  if (cat === 'all') return q[0] + q[1] + q[2] + q[3]
  if (cat === 'severe') return q[0] + q[1]
  if (cat === 'closure') return q[0]
  if (cat === 'danger') return q[1]
  if (cat === 'caution') return q[2]
  if (cat === 'info') return q[3]
  return 0
}

/** The park's alerts in the slice of time and category the map is showing. */
export function mapAlerts(p: HistoricalMapParkItem, win: MapWindowKey, month: string | null, cat: MapCategoryFilter): MapAlertItem[] {
  const source = win === 'now' && !month ? p.nowAlerts : p.histAlerts
  return source.filter((a) => {
    if (month && !a.day.startsWith(month)) return false
    if (cat === 'severe') return a.category === 'closure' || a.category === 'danger'
    return cat === 'all' || a.category === cat
  })
}

/** The colour of a park's circle: its most serious category in view. */
function worst(q: CatQuad, cat: MapCategoryFilter): CategoryKey {
  if (cat !== 'severe' && cat !== 'all') return cat
  if (q[0] > 0) return 'closure'
  if (q[1] > 0) return 'danger'
  if (q[2] > 0) return 'caution'
  return 'info'
}

const inMid = (x: number, y: number) => x >= MID.x && x <= MID.x + MID.w && y >= MID.y && y <= MID.y + MID.h

/**
 * US map with one circle per park, sized by how many alerts it has in view.
 * The bars underneath are the same count by month: click one to map that month,
 * or play through the year.
 */
export default function HistoricalParkMap({
  parks,
  refCoords,
  months,
  category,
  windowKey,
  onWindowChange,
  monthIdx,
  onMonthIdxChange,
  selectedCode,
  onSelect,
  controls,
  legend,
}: {
  parks: HistoricalMapParkItem[]
  /** Every park in scope, drawn as faint dots so parks without alerts still show. */
  refCoords: { code: string; x: number; y: number }[]
  months: string[]
  category: MapCategoryFilter
  windowKey: MapWindowKey
  onWindowChange: (w: MapWindowKey) => void
  monthIdx: number | null
  onMonthIdxChange: (m: number | null) => void
  selectedCode: string | null
  onSelect: (code: string | null) => void
  controls?: React.ReactNode
  legend?: React.ReactNode
}) {
  const [playing, setPlaying] = useState(false)
  const [zoomed, setZoomed] = useState(false)
  const [hoverCode, setHoverCode] = useState<string | null>(null)
  const isPlaying = playing && monthIdx !== null

  useEffect(() => {
    if (!isPlaying) return
    const timer = setTimeout(() => {
      if (monthIdx + 1 >= months.length) {
        setPlaying(false)
        onMonthIdxChange(null)
      } else {
        onMonthIdxChange(monthIdx + 1)
      }
    }, 950)
    return () => clearTimeout(timer)
  }, [isPlaying, monthIdx, months.length, onMonthIdxChange])

  const togglePlay = () => {
    if (isPlaying) {
      setPlaying(false)
      return
    }
    onWindowChange('yr1')
    onMonthIdxChange(monthIdx !== null && monthIdx < months.length - 1 ? monthIdx : 0)
    setPlaying(true)
  }

  const pickWindow = (w: MapWindowKey) => {
    setPlaying(false)
    onMonthIdxChange(null)
    onWindowChange(w)
  }

  const pickMonth = (i: number) => {
    setPlaying(false)
    onWindowChange('yr1')
    onMonthIdxChange(monthIdx === i ? null : i)
  }

  const refDots = useMemo(() => {
    const circles = refCoords.map((p) => `<circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="2.2"/>`).join('')
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}"><g fill="#8a857a" fill-opacity="0.45">${circles}</g></svg>`
    return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`
  }, [refCoords])

  const visible = useMemo(
    () =>
      parks
        .map((p) => {
          const q = quadForSlice(p, windowKey, monthIdx)
          return { ...p, count: countFromQuad(q, category), kind: worst(q, category) }
        })
        .filter((p) => p.count > 0),
    [parks, windowKey, monthIdx, category]
  )
  const plotted = useMemo(
    () =>
      visible
        .filter((p): p is typeof p & { x: number; y: number } => p.x !== null && p.y !== null)
        // Big circles underneath, so a small one is never hidden.
        .sort((a, b) => b.count - a.count || DRAW_RANK[a.kind] - DRAW_RANK[b.kind]),
    [visible]
  )
  const offMap = visible.filter((p) => p.x === null).sort((a, b) => b.count - a.count || a.name.localeCompare(b.name))

  // One scale for every month, so playing through the year compares like with like.
  const max = useMemo(() => {
    if (monthIdx === null) return Math.max(1, ...plotted.map((p) => p.count))
    return Math.max(1, ...parks.flatMap((p) => p.byMonth.map((q) => countFromQuad(q, category))))
  }, [monthIdx, plotted, parks, category])

  const midCount = plotted.filter((p) => inMid(p.x, p.y)).length
  const isZoomed = zoomed && midCount > 0
  const view = isZoomed ? MID : { x: 0, y: 0, w: W, h: H }
  const scale = isZoomed ? 0.24 : 1
  const radius = (v: number) => Math.max(3, Math.sqrt(v / max) * MAX_R) * scale
  const shown = isZoomed ? plotted.filter((p) => inMid(p.x, p.y)) : plotted

  const labels = placeLabels(shown, view, radius, LABEL_SIZE * scale, 7)

  const totals = useMemo(
    () => months.map((_, i) => parks.reduce((sum, p) => sum + countFromQuad(p.byMonth[i] ?? [0, 0, 0, 0], category), 0)),
    [parks, months, category]
  )
  const maxTotal = Math.max(1, ...totals)
  const total = visible.reduce((sum, p) => sum + p.count, 0)
  const summary = `${fmt(total)} at ${fmt(visible.length)} ${visible.length === 1 ? 'park' : 'parks'}`
  const hovered = shown.find((p) => p.code === hoverCode) ?? null
  const sizes = [...new Set([1, max])]

  return (
    <div>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2 py-3">
        <Segmented
          label="When the alerts were posted"
          options={[
            ['now', 'Now'],
            ['d30', '30 days'],
            ['m6', '6 months'],
            ['yr1', yearRange(months)],
          ]}
          value={monthIdx === null ? windowKey : null}
          onChange={pickWindow}
        />
        {controls}
        <p className="ml-auto text-sm text-ink-muted" aria-live="polite">
          {summary}
        </p>
      </div>

      <div className="relative w-full" style={{ aspectRatio: `${view.w} / ${view.h}`, maxHeight: isZoomed ? '30rem' : undefined }}>
        <svg
          viewBox={`${view.x} ${view.y} ${view.w} ${view.h}`}
          className={`block h-full w-full ${isZoomed ? '' : 'overflow-visible'}`}
          role="group"
          aria-label={`Map of the United States: ${summary}.`}
          onMouseLeave={() => setHoverCode(null)}
        >
          <image href="/maps/us-albers.svg" x={0} y={0} width={W} height={H} />
          <image href={refDots} x={0} y={0} width={W} height={H} />

          {!isZoomed && midCount >= 6 && (
            <rect
              x={MID.x}
              y={MID.y}
              width={MID.w}
              height={MID.h}
              fill="transparent"
              stroke="var(--ink-muted)"
              strokeOpacity={0.6}
              className="cursor-zoom-in"
              onClick={() => setZoomed(true)}
            >
              <title>Zoom in on Virginia to New Jersey</title>
            </rect>
          )}

          {shown.map((p) => {
            const on = hoverCode === p.code || selectedCode === p.code
            return (
              <circle
                key={p.code}
                cx={p.x}
                cy={p.y}
                r={radius(p.count)}
                fill={`var(--cat-${p.kind})`}
                stroke={on ? 'var(--band-accent)' : 'var(--paper)'}
                strokeWidth={(on ? 3 : 1.2) * scale}
                className="cursor-pointer outline-none"
                role="button"
                tabIndex={0}
                aria-pressed={selectedCode === p.code}
                aria-label={`${p.name}: ${p.count}`}
                onMouseEnter={() => setHoverCode(p.code)}
                onFocus={() => setHoverCode(p.code)}
                onBlur={() => setHoverCode(null)}
                onClick={() => onSelect(selectedCode === p.code ? null : p.code)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault()
                    onSelect(selectedCode === p.code ? null : p.code)
                  }
                }}
              />
            )
          })}

          <g className="hidden sm:inline" pointerEvents="none" aria-hidden="true">
            {labels.map((l) => (
              <text
                key={l.code}
                x={l.x}
                y={l.y}
                textAnchor={l.anchor}
                fontSize={LABEL_SIZE * scale}
                fontWeight={500}
                fill="var(--ink)"
                stroke="var(--map-halo)"
                strokeWidth={3.5 * scale}
                strokeLinejoin="round"
                paintOrder="stroke"
              >
                {l.text}
              </text>
            ))}
          </g>
        </svg>

        {isZoomed && (
          <button type="button" onClick={() => setZoomed(false)} className="btn-secondary absolute left-0 top-0">
            Back to the whole map
          </button>
        )}
        {hovered && <MapTooltip park={hovered} view={view} />}
      </div>

      <div className="mt-2 flex flex-wrap items-center justify-between gap-x-6 gap-y-2 text-sm">
        {legend}
        <span className="hidden items-center gap-3 text-ink-muted sm:flex" aria-hidden="true">
          {sizes.map((v) => {
            const r = Math.max(2.5, Math.sqrt(v / max) * MAX_R * 0.76)
            return (
              <span key={v} className="flex items-center gap-1.5">
                <svg width={r * 2 + 2} height={r * 2 + 2}>
                  <circle cx={r + 1} cy={r + 1} r={r} fill="none" stroke="currentColor" />
                </svg>
                {v}
              </span>
            )
          })}
          {max === 1 ? 'alert' : 'alerts'}
        </span>
      </div>

      {offMap.length > 0 && (
        <p className="mt-2 text-sm text-ink-muted">
          Not on the map:{' '}
          {offMap.map((p, i) => (
            <span key={p.code}>
              {i > 0 && ', '}
              <Link href={parkPath(p.code)} className="text-ink-muted no-underline hover:text-ink hover:underline">
                {placeName(p.name)}
              </Link>{' '}
              ({p.count})
            </span>
          ))}
        </p>
      )}

      {months.length > 1 && (
        <div className="mt-5 flex items-end gap-4">
          <button
            type="button"
            onClick={togglePlay}
            aria-label={isPlaying ? 'Pause' : 'Play the year month by month'}
            className="btn-secondary mb-6 h-10 w-10 shrink-0 !p-0"
          >
            <svg viewBox="0 0 12 12" className="h-3 w-3" fill="currentColor" aria-hidden="true">
              {isPlaying ? <path d="M2 1h3v10H2zM7 1h3v10H7z" /> : <path d="M2 1l9 5-9 5z" />}
            </svg>
          </button>
          <ol className="grid min-w-0 flex-1 gap-1.5" style={{ gridTemplateColumns: `repeat(${months.length}, minmax(0, 1fr))` }}>
            {months.map((m, i) => (
              <li key={m}>
                <button
                  type="button"
                  aria-pressed={monthIdx === i}
                  aria-label={`${monthName(m, 'long')}: ${fmt(totals[i])}`}
                  title={`${monthName(m, 'long')}: ${fmt(totals[i])}`}
                  onClick={() => pickMonth(i)}
                  className={`group block w-full cursor-pointer text-xs hover:text-ink ${monthIdx === i ? 'font-semibold text-ink' : 'text-ink-muted'}`}
                >
                  <span className="flex h-14 items-end border-b border-rule">
                    <span
                      className={`block w-full ${monthIdx === i ? 'bg-band-accent' : 'bg-chart/75 group-hover:bg-chart'}`}
                      style={{ height: totals[i] > 0 ? `max(2px, ${(totals[i] / maxTotal) * 100}%)` : 0 }}
                    />
                  </span>
                  <span className="mt-1 block">
                    <span className="sm:hidden">{monthName(m).slice(0, 1)}</span>
                    <span className="hidden sm:inline">{monthName(m)}</span>
                  </span>
                </button>
              </li>
            ))}
          </ol>
        </div>
      )}
    </div>
  )
}
