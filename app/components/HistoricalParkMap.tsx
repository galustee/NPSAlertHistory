'use client'

import Link from 'next/link'
import { useEffect, useMemo, useState } from 'react'
import type { CategoryKey } from '@/lib/categories'
import { alertPath, parkPath } from '@/lib/paths'

export type MapWindowKey = 'now' | 'd30' | 'm6' | 'yr1'
export type MapCategoryFilter = CategoryKey | 'all' | 'severe'
export type CatQuad = [number, number, number, number]

export interface HistoricalMapAlertItem {
  id: string
  title: string
  category: CategoryKey
  day?: string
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
  nowAlerts: { id: string; title: string; category: CategoryKey }[]
  histAlerts: { id: string; title: string; category: CategoryKey; day: string }[]
}

const W = 975
const H = 610
// Room under the map so Dry Tortugas and its label are not cut off.
const VIEW_H = H + 24
const MAX_R = 16
const MID = { x: 785, y: 195, w: 105, h: 110 }
const fmt = (n: number) => n.toLocaleString('en-US')

const NAMES: Record<CategoryKey, string> = {
  closure: 'Closure',
  danger: 'Danger',
  caution: 'Caution',
  info: 'Info',
  other: 'Other',
}

const WINDOW_LABELS: Record<MapWindowKey, string> = {
  now: 'Now',
  d30: '30 days',
  m6: '6 months',
  yr1: 'Archive',
}

const WINDOW_PROSE: Record<MapWindowKey, string> = {
  now: 'active now',
  d30: 'posted in last 30 days',
  m6: 'posted in last 6 months',
  yr1: 'posted in archive',
}

const SEVERITY_DRAW_RANK: Record<CategoryKey, number> = {
  info: 0,
  caution: 1,
  closure: 2,
  danger: 3,
  other: -1,
}

function monthShort(ym: string): string {
  return new Date(ym + '-15T12:00:00Z').toLocaleDateString('en-US', { month: 'short', timeZone: 'UTC' })
}

function monthRangeQuery(ym: string): string {
  const [y, m] = ym.split('-').map(Number)
  const lastDay = new Date(Date.UTC(y, m, 0)).getUTCDate()
  return `from=${ym}-01&to=${ym}-${String(lastDay).padStart(2, '0')}`
}

function shortParkLabel(name: string): string {
  return name
    .replace(/\s+National\s+Park\s+and\s+Preserve$/i, '')
    .replace(/\s+National\s+Park$/i, '')
    .replace(/\s+National\s+and\s+State\s+Parks$/i, '')
    .replace(/\s+National\s+Monument$/i, ' NM')
    .replace(/\s+National\s+Seashore$/i, ' NS')
    .replace(/\s+National\s+Recreation\s+Area$/i, ' NRA')
    .replace(/\s+National\s+Historic\s+Site$/i, ' NHS')
    .replace(/\s+National\s+Historical\s+Park$/i, ' NHP')
    .replace(/\s+National\s+Military\s+Park$/i, ' NMP')
    .replace(/\s+Parkway$/i, ' Pkwy')
    .replace(/Sequoia\s*&\s*Kings Canyon/i, 'Sequoia & Kings')
    .replace(/Great Smoky Mountains/i, 'Great Smoky Mtns')
    .trim()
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

function worstFromQuad(q: CatQuad, cat: MapCategoryFilter): CategoryKey {
  if (cat === 'severe') return q[0] > 0 ? 'closure' : 'danger'
  if (cat !== 'all') return cat
  if (q[0] > 0) return 'closure'
  if (q[1] > 0) return 'danger'
  if (q[2] > 0) return 'caution'
  return 'info'
}

function inMidAtlantic(x: number, y: number): boolean {
  return x >= MID.x && x <= MID.x + MID.w && y >= MID.y && y <= MID.y + MID.h
}

/**
 * Frameless Albers USA proportional-circle map:
 * - Single circle geometry so the size legend always matches plotted marks.
 * - Faint mapped-park reference dots underneath via one SVG data URI.
 * - Direct collision-free labels on top 5 parks in the active slice.
 * - `Now / 30d / 6m / 2026` window switcher, 12-month bar scrubber, Mid-Atlantic
 *   corridor zoom, and inline hairline-ruled park preview.
 */
export default function HistoricalParkMap({
  parks,
  allParkCoords = [],
  months,
  category,
  windowKey,
  onWindowChange,
  monthIdx,
  onMonthIdxChange,
  refUnitsLabel,
}: {
  parks: HistoricalMapParkItem[]
  allParkCoords?: { code: string; x: number; y: number }[]
  months: string[]
  category: MapCategoryFilter
  windowKey: MapWindowKey
  onWindowChange: (w: MapWindowKey) => void
  monthIdx: number | null
  onMonthIdxChange: (m: number | null) => void
  refUnitsLabel?: string
}) {
  const [playing, setPlaying] = useState(false)
  const [zoomMidAtlantic, setZoomMidAtlantic] = useState(false)
  const [hoverCode, setHoverCode] = useState<string | null>(null)
  const [selectedCode, setSelectedCode] = useState<string | null>(null)

  const isPlaying = playing && monthIdx !== null

  useEffect(() => {
    if (!isPlaying || months.length === 0) return
    const timer = setInterval(() => {
      if (monthIdx === null) {
        setPlaying(false)
        return
      }
      if (monthIdx + 1 >= months.length) {
        setPlaying(false)
        onMonthIdxChange(null)
      } else {
        onMonthIdxChange(monthIdx + 1)
      }
    }, 950)
    return () => clearInterval(timer)
  }, [isPlaying, monthIdx, months.length, onMonthIdxChange])

  const handleTogglePlay = () => {
    if (isPlaying) {
      setPlaying(false)
      return
    }
    if (months.length === 0) return
    onWindowChange('yr1')
    onMonthIdxChange(monthIdx !== null && monthIdx < months.length - 1 ? monthIdx : 0)
    setPlaying(true)
  }

  const handleSelectWindow = (w: MapWindowKey) => {
    setPlaying(false)
    onMonthIdxChange(null)
    onWindowChange(w)
  }

  const handleSelectMonth = (idx: number) => {
    setPlaying(false)
    if (monthIdx === idx) {
      onMonthIdxChange(null)
    } else {
      onWindowChange('yr1')
      onMonthIdxChange(idx)
    }
  }

  const yr1Label =
    months.length > 0 && months[0].slice(0, 4) === months[months.length - 1].slice(0, 4)
      ? months[0].slice(0, 4)
      : months.length > 0
        ? `${months[0].slice(0, 4)}–${months[months.length - 1].slice(2, 4)}`
        : WINDOW_LABELS.yr1
  const windowLabel = (w: MapWindowKey) => (w === 'yr1' ? yr1Label : WINDOW_LABELS[w])
  const windowProse = (w: MapWindowKey) =>
    w === 'yr1' ? `posted in ${yr1Label}` : WINDOW_PROSE[w]

  const refDotsUri = useMemo(() => {
    if (allParkCoords.length === 0) return null
    const circles = allParkCoords
      .map((p) => `<circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="2.2"/>`)
      .join('')
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}"><g fill="#6b716c" fill-opacity="0.30">${circles}</g></svg>`
    return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`
  }, [allParkCoords])

  const zoomedRefDots = useMemo(
    () => allParkCoords.filter((p) => inMidAtlantic(p.x, p.y)),
    [allParkCoords]
  )

  const visible = useMemo(() => {
    return parks
      .map((p) => {
        const q = quadForSlice(p, windowKey, monthIdx)
        const count = countFromQuad(q, category)
        const kind = worstFromQuad(q, category)
        return { ...p, displayCount: count, displayKind: kind }
      })
      .filter((p) => p.displayCount > 0)
  }, [parks, windowKey, monthIdx, category])

  const plotted = useMemo(
    () => visible.filter((p): p is typeof p & { x: number; y: number } => p.x !== null && p.y !== null),
    [visible]
  )
  const territories = useMemo(
    () =>
      visible
        .filter((p) => p.x === null && !p.systemWide)
        .sort((a, b) => b.displayCount - a.displayCount || a.name.localeCompare(b.name)),
    [visible]
  )
  const systemWide = useMemo(() => visible.filter((p) => p.systemWide), [visible])

  const midAtlanticCount = useMemo(() => plotted.filter((p) => inMidAtlantic(p.x, p.y)).length, [plotted])
  const isZoomed = zoomMidAtlantic && midAtlanticCount > 0

  const globalMonthMax = useMemo(() => {
    let best = 1
    for (const p of parks) {
      for (let i = 0; i < months.length; i++) {
        const v = countFromQuad(p.byMonth[i] ?? [0, 0, 0, 0], category)
        if (v > best) best = v
      }
    }
    return best
  }, [parks, months.length, category])

  const max = useMemo(
    () => (monthIdx !== null ? globalMonthMax : Math.max(1, ...plotted.map((p) => p.displayCount))),
    [monthIdx, globalMonthMax, plotted]
  )
  const radius = (v: number) => (v <= 0 ? 0 : Math.max(4.5, Math.sqrt(v / max) * MAX_R))

  // Draw largest circles underneath and smaller / Danger dots on top so nothing hides.
  const ordered = useMemo(
    () =>
      [...plotted].sort((a, b) => {
        if (b.displayCount !== a.displayCount) return b.displayCount - a.displayCount
        return SEVERITY_DRAW_RANK[a.displayKind] - SEVERITY_DRAW_RANK[b.displayKind]
      }),
    [plotted]
  )

  const vb = isZoomed ? MID : { x: 0, y: 0, w: W, h: VIEW_H }
  const markerScale = isZoomed ? 0.24 : 1

  const mapLabels = useMemo(() => {
    const labelSrc = [...plotted]
      .filter((p) => !isZoomed || inMidAtlantic(p.x, p.y))
      .sort((a, b) => b.displayCount - a.displayCount || a.name.localeCompare(b.name))
    const boxes: { x0: number; x1: number; y0: number; y1: number }[] = []
    const out: { code: string; text: string; x: number; y: number; anchor: 'start' | 'end' }[] = []
    const fontSize = isZoomed ? 3.5 : 20
    const charW = fontSize * 0.58
    for (const p of labelSrc) {
      if (out.length >= 5) break
      const text = shortParkLabel(p.name)
      const r = radius(p.displayCount) * markerScale
      const pad = isZoomed ? 2 : 7
      const w = text.length * charW + pad * 2
      const h = fontSize * 1.15
      const candidates: { x: number; y: number; anchor: 'start' | 'end' }[] = [
        { x: p.x + r + pad, y: p.y + fontSize * 0.34, anchor: 'start' },
        { x: p.x - r - pad, y: p.y + fontSize * 0.34, anchor: 'end' },
      ]
      for (const c of candidates) {
        const x0 = c.anchor === 'start' ? c.x : c.x - w
        const x1 = x0 + w
        if (x0 < vb.x + pad || x1 > vb.x + vb.w - pad) continue
        const y0 = c.y - h
        const y1 = c.y + h * 0.2
        // Never print a name across another park's circle.
        const overDot = plotted.some((q) => {
          if (q.code === p.code) return false
          const qr = radius(q.displayCount) * markerScale
          return q.x + qr > x0 && q.x - qr < x1 && q.y + qr > y0 && q.y - qr < y1
        })
        if (overDot) continue
        if (boxes.some((b) => !(x1 < b.x0 || x0 > b.x1 || y1 < b.y0 || y0 > b.y1))) continue
        boxes.push({ x0, x1, y0, y1 })
        out.push({ code: p.code, text, ...c })
        break
      }
    }
    return out
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [plotted, isZoomed, max, markerScale, vb.x, vb.w])

  const hovered = useMemo(() => plotted.find((p) => p.code === hoverCode) ?? null, [plotted, hoverCode])
  const selected = useMemo(() => visible.find((p) => p.code === selectedCode) ?? null, [visible, selectedCode])
  const sizes = [...new Set([1, Math.round(max / 3), max])].filter((v) => v >= 1)

  const totalAlertsVisible = visible.reduce((sum, p) => sum + p.displayCount, 0)

  const monthlyTotals = useMemo(() => {
    return months.map((_, i) =>
      parks.reduce((sum, p) => sum + countFromQuad(p.byMonth[i] ?? [0, 0, 0, 0], category), 0)
    )
  }, [parks, months, category])
  const maxMonthlyTotal = Math.max(1, ...monthlyTotals)

  const tooltipLeftPct = hovered ? ((hovered.x - vb.x) / vb.w) * 100 : 0
  const tooltipTopPct = hovered ? ((hovered.y - vb.y) / vb.h) * 100 : 0

  const activeMonthStr = monthIdx !== null ? months[monthIdx] : null
  const parkWord = visible.length === 1 ? 'park' : 'parks'
  const alertWord = totalAlertsVisible === 1 ? 'alert' : 'alerts'
  const catPhrase =
    category === 'all'
      ? `${alertWord} `
      : category === 'severe'
        ? 'closure and danger alerts '
        : `${NAMES[category].toLowerCase()} alerts `
  const sliceSummary = activeMonthStr
    ? `${fmt(totalAlertsVisible)} ${catPhrase}in ${monthShort(activeMonthStr)}, ${visible.length} ${parkWord}`
    : `${fmt(totalAlertsVisible)} ${catPhrase}${windowProse(windowKey)}, ${visible.length} ${parkWord}`

  const matchesCategory = (c: CategoryKey) =>
    category === 'all' || (category === 'severe' ? c === 'closure' || c === 'danger' : c === category)

  const previewAlerts: HistoricalMapAlertItem[] = useMemo(() => {
    if (!selected) return []
    if (monthIdx === null && windowKey === 'now') {
      return selected.nowAlerts.filter((a) => matchesCategory(a.category)).slice(0, 4)
    }
    return selected.histAlerts
      .filter((a) => {
        if (!matchesCategory(a.category)) return false
        if (activeMonthStr && !a.day.startsWith(activeMonthStr)) return false
        return true
      })
      .slice(0, 4)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selected, monthIdx, windowKey, category, activeMonthStr])

  const selectedChangesHref = selected
    ? activeMonthStr
      ? `/changes?park=${selected.code}&${monthRangeQuery(activeMonthStr)}`
      : `/parks/${selected.code}`
    : '/parks'

  return (
    <div>
      {/* Window controls + Mid-Atlantic zoom */}
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <div role="group" aria-label="Map time window" className="inline-flex border border-rule bg-paper text-xs">
          {(['now', 'd30', 'm6', 'yr1'] as const).map((w, idx) => {
            const active = monthIdx === null && windowKey === w
            return (
              <button
                key={w}
                type="button"
                aria-pressed={active}
                onClick={() => handleSelectWindow(w)}
                className={`cursor-pointer px-2.5 py-1 font-medium transition-colors ${idx > 0 ? 'border-l border-rule' : ''} ${
                  active ? 'bg-band text-band-ink' : 'text-ink-muted hover:text-ink'
                }`}
              >
                {windowLabel(w)}
              </button>
            )
          })}
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <span className="text-xs text-ink-muted tabular">{sliceSummary}</span>
          {(isZoomed || midAtlanticCount >= 2) && (
            <button
              type="button"
              onClick={() => {
                setZoomMidAtlantic((z) => !z)
                setHoverCode(null)
              }}
              className={
                isZoomed
                  ? 'cursor-pointer border border-band bg-band px-2 py-0.5 text-xs font-medium text-band-ink'
                  : 'cursor-pointer border border-rule bg-transparent px-2 py-0.5 text-xs text-ink hover:bg-paper-raised/60'
              }
            >
              {isZoomed ? 'Full US' : `Mid-Atlantic (${midAtlanticCount})`}
            </button>
          )}
        </div>
      </div>

      {/* Frameless Albers USA Map floating directly on paper */}
      <div
        className="relative w-full"
        style={{ aspectRatio: isZoomed ? `${MID.w} / ${MID.h}` : `${W} / ${VIEW_H}`, maxHeight: isZoomed ? '420px' : undefined }}
      >
        <svg
          viewBox={`${vb.x} ${vb.y} ${vb.w} ${vb.h}`}
          className="block h-full w-full"
          role="img"
          aria-label={`United States map showing ${sliceSummary}.`}
          onMouseLeave={() => setHoverCode(null)}
        >
          <image href="/maps/us-albers.svg" x={0} y={0} width={W} height={H} />
          {!isZoomed && refDotsUri && <image href={refDotsUri} x={0} y={0} width={W} height={H} />}
          {isZoomed && zoomedRefDots.length > 0 && (
            <g fill="#6b716c" fillOpacity={0.32} pointerEvents="none">
              {zoomedRefDots.map((p) => (
                <circle key={`ref-${p.code}`} cx={p.x} cy={p.y} r={2.2 * markerScale} />
              ))}
            </g>
          )}

          {!isZoomed && midAtlanticCount >= 2 && (
            <g
              className="cursor-pointer"
              onClick={() => {
                setZoomMidAtlantic(true)
                setHoverCode(null)
              }}
            >
              <title>Zoom into Mid-Atlantic / DC</title>
              <rect
                x={MID.x}
                y={MID.y}
                width={MID.w}
                height={MID.h}
                fill="var(--band-accent)"
                fillOpacity={0.05}
                stroke="var(--band-accent)"
                strokeWidth={1.3}
                strokeDasharray="4 3"
              />
            </g>
          )}

          {ordered.map((p) => {
            if (isZoomed && !inMidAtlantic(p.x, p.y)) return null
            const isSel = selectedCode === p.code
            const isHov = hoverCode === p.code
            const r = radius(p.displayCount) * markerScale
            return (
              <g
                key={p.code}
                className="cursor-pointer"
                role="button"
                tabIndex={0}
                aria-label={`${p.name}: ${p.displayCount} alert${p.displayCount === 1 ? '' : 's'}.`}
                onMouseEnter={() => setHoverCode(p.code)}
                onClick={() => setSelectedCode((prev) => (prev === p.code ? null : p.code))}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault()
                    setSelectedCode((prev) => (prev === p.code ? null : p.code))
                  }
                }}
              >
                {isSel && (
                  <circle
                    cx={p.x}
                    cy={p.y}
                    r={r + 4 * markerScale}
                    fill="none"
                    stroke="var(--band-accent)"
                    strokeWidth={2.2 * markerScale}
                  />
                )}
                <circle
                  cx={p.x}
                  cy={p.y}
                  r={r}
                  fill={`var(--cat-${p.displayKind})`}
                  fillOpacity={isHov || isSel ? 0.98 : 0.78}
                  stroke="var(--paper)"
                  strokeWidth={(isHov ? 1.8 : 0.95) * markerScale}
                />
              </g>
            )
          })}

          {mapLabels.map((l) => (
            <text
              key={`lbl-${l.code}`}
              x={l.x}
              y={l.y}
              textAnchor={l.anchor}
              fontSize={isZoomed ? 3.5 : 20}
              className="max-sm:hidden"
              fontWeight={600}
              fill="var(--ink)"
              style={{
                paintOrder: 'stroke',
                stroke: 'var(--paper)',
                strokeWidth: isZoomed ? 0.9 : 5,
                strokeLinejoin: 'round',
              }}
              pointerEvents="none"
            >
              {l.text}
            </text>
          ))}
        </svg>

        {hovered && (
          <div
            className={`pointer-events-none absolute z-10 -translate-y-full whitespace-nowrap border border-rule-strong bg-surface px-2.5 py-1 text-xs shadow-sm ${
              tooltipLeftPct < 20 ? '-translate-x-2' : tooltipLeftPct > 80 ? '-translate-x-[calc(100%-0.5rem)]' : '-translate-x-1/2'
            }`}
            style={{
              left: `${Math.min(Math.max(tooltipLeftPct, 4), 96)}%`,
              top: `calc(${Math.min(Math.max(tooltipTopPct, 14), 94)}% - 12px)`,
            }}
          >
            <span className="font-semibold">{hovered.name}</span>
            {hovered.states && <span className="ml-1.5 text-xs text-ink-muted">{hovered.states}</span>}{' '}
            <span className="text-ink-muted tabular">
              {hovered.displayCount} {hovered.displayCount === 1 ? 'alert' : 'alerts'} {activeMonthStr ? `in ${monthShort(activeMonthStr)}` : ''}
            </span>
          </div>
        )}
      </div>

      {/* Compact size + reference legend (above the fold on 1280×850) */}
      <div className="mt-1 flex flex-wrap items-center justify-between gap-x-4 gap-y-1 text-xs text-ink-muted">
        <span className="inline-flex flex-wrap items-center gap-x-1.5">
          {allParkCoords.length > 0 && (
            <>
              <span className="inline-block h-1.5 w-1.5 rounded-full bg-ink-muted/45" aria-hidden="true" />
              <span className="mr-2.5">{refUnitsLabel ?? `${fmt(allParkCoords.length)} NPS units`}</span>
            </>
          )}
          {(category === 'all' || category === 'severe') && <span>Color shows the most severe alert.</span>}
        </span>
        <span className="flex items-center gap-2" aria-hidden="true">
          {sizes.map((v) => {
            const r = Math.min(9, radius(v) * 0.72)
            return (
              <span key={v} className="flex items-end gap-1">
                <svg width={r * 2 + 2} height={r * 2 + 2}>
                  <circle cx={r + 1} cy={r + 1} r={r} fill="none" stroke="var(--ink-muted)" />
                </svg>
                <span className="tabular">{v}</span>
              </span>
            )
          })}
          <span>{sizes[sizes.length - 1] === 1 ? 'alert' : 'alerts'}</span>
        </span>
      </div>

      {/* Frameless 12-Month Scrubber */}
      {months.length > 1 && (
        <div className="mt-3 border-t border-rule pt-2.5">
          <div className="mb-1.5 flex items-baseline justify-between text-xs text-ink-muted">
            <span className="">Posted by month</span>
            <span className="tabular">
              {activeMonthStr
                ? `${monthShort(activeMonthStr)}: ${fmt(monthlyTotals[monthIdx!] ?? 0)}`
                : `${yr1Label}: ${fmt(monthlyTotals.reduce((a, b) => a + b, 0))}`}
            </span>
          </div>
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={handleTogglePlay}
              aria-label={isPlaying ? 'Pause monthly playback' : 'Play alerts month by month'}
              className={`inline-flex h-7 shrink-0 cursor-pointer items-center gap-1.5 border px-2.5 text-xs font-medium transition-colors ${
                isPlaying
                  ? 'border-band bg-band text-band-ink'
                  : 'border-rule bg-paper text-ink hover:border-rule-strong hover:bg-paper-raised'
              }`}
            >
              <span aria-hidden="true">{isPlaying ? '❚❚' : '▶'}</span>
              <span>{isPlaying ? 'Pause' : 'Play'}</span>
            </button>

            <div className="min-w-0 flex-1">
              <div
                className="grid h-7 items-end gap-1 border-b border-rule"
                style={{ gridTemplateColumns: `repeat(${months.length}, minmax(0, 1fr))` }}
              >
                {months.map((m, i) => {
                  const v = monthlyTotals[i] ?? 0
                  const hPct = v > 0 ? (v / maxMonthlyTotal) * 100 : 0
                  const isSel = monthIdx === i
                  return (
                    <button
                      key={m}
                      type="button"
                      onClick={() => handleSelectMonth(i)}
                      title={`${monthShort(m)}: ${fmt(v)} ${v === 1 ? 'alert' : 'alerts'}`}
                      aria-pressed={isSel}
                      className="group flex h-full cursor-pointer flex-col items-center justify-end"
                    >
                      {v > 0 ? (
                        <span
                          style={{ height: `${hPct}%`, minHeight: '2px' }}
                          className={`block w-full transition-colors ${
                            isSel
                              ? 'bg-band-accent'
                              : monthIdx !== null
                                ? 'bg-chart/30 group-hover:bg-chart/70'
                                : 'bg-chart/70 group-hover:bg-band-accent'
                          }`}
                        />
                      ) : (
                        <span className="block h-0 w-full" aria-hidden="true" />
                      )}
                    </button>
                  )
                })}
              </div>
              <div
                className="mt-1 grid text-xs text-ink-muted"
                style={{ gridTemplateColumns: `repeat(${months.length}, minmax(0, 1fr))` }}
              >
                {months.map((m, i) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => handleSelectMonth(i)}
                    className={`cursor-pointer text-center ${
                      monthIdx === i ? 'font-semibold text-ink' : 'hover:text-ink'
                    }`}
                  >
                    {monthShort(m).slice(0, 1)}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Selected Park Preview (frameless hairline block) */}
      {selected && (
        <div className="mt-4 border-y border-rule-strong py-3" aria-live="polite">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <p className="flex flex-wrap items-baseline gap-x-2">
                <Link href={parkPath(selected.code)} className="text-base font-semibold no-underline hover:underline">
                  {selected.name}
                </Link>
                {selected.states && (
                  <span className="text-xs text-ink-muted">{selected.states.replaceAll(',', ', ')}</span>
                )}
              </p>
              <p className="mt-0.5 text-xs text-ink-muted tabular">
                {selected.displayCount} {selected.displayCount === 1 ? 'alert' : 'alerts'}{' '}
                {activeMonthStr ? `in ${monthShort(activeMonthStr)}` : windowProse(windowKey)}
              </p>
            </div>
            <div className="flex items-center gap-3 text-xs">
              <Link href={selectedChangesHref} className="font-medium no-underline hover:underline">
                {activeMonthStr ? `${monthShort(activeMonthStr)} log` : 'Open park'}
              </Link>
              <button
                type="button"
                onClick={() => setSelectedCode(null)}
                aria-label="Close park preview"
                className="cursor-pointer text-sm text-ink-muted hover:text-ink"
              >
                ×
              </button>
            </div>
          </div>

          {previewAlerts.length > 0 && (
            <ul className="mt-2.5 divide-y divide-rule text-sm">
              {previewAlerts.map((a) => (
                <li key={a.id} className="flex items-baseline gap-2 py-1.5">
                  <span
                    aria-hidden="true"
                    className="h-2 w-2 shrink-0 translate-y-[-1px] rounded-full"
                    style={{ background: `var(--cat-${a.category})` }}
                    title={NAMES[a.category]}
                  />
                  <Link href={alertPath(selected.code, a.id, a.title)} className="min-w-0 flex-1 truncate font-medium no-underline hover:underline">
                    {a.title}
                  </Link>
                  {a.day && <span className="shrink-0 text-xs text-ink-muted tabular">{a.day.slice(5)}</span>}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      {/* Compact inline territories & system-wide links */}
      {(territories.length > 0 || systemWide.length > 0) && (
        <div className="mt-3 space-y-1 border-t border-rule pt-2.5 text-xs text-ink-muted">
          {territories.length > 0 && (
            <p className="leading-relaxed">
              <span className="text-xs">Territories: </span>
              {territories.map((p, i) => (
                <span key={p.code}>
                  {i > 0 ? ', ' : ''}
                  <button
                    type="button"
                    onClick={() => setSelectedCode((prev) => (prev === p.code ? null : p.code))}
                    className={`cursor-pointer text-left hover:text-ink hover:underline ${
                      selectedCode === p.code ? 'font-semibold text-ink underline' : 'text-ink-muted'
                    }`}
                  >
                    {shortParkLabel(p.name)}
                  </button>{' '}
                  <span className="text-xs tabular">({p.displayCount})</span>
                </span>
              ))}
            </p>
          )}
          {systemWide.length > 0 && (
            <p className="leading-relaxed">
              <span className="text-xs">System-wide: </span>
              {systemWide.map((p, i) => (
                <span key={p.code}>
                  {i > 0 ? ', ' : ''}
                  <Link href={parkPath(p.code)} className="text-ink-muted no-underline hover:text-ink hover:underline">
                    {p.name}
                  </Link>{' '}
                  <span className="text-xs tabular">({p.displayCount})</span>
                </span>
              ))}
            </p>
          )}
        </div>
      )}
    </div>
  )
}
