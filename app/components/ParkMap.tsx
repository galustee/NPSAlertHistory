'use client'

import Link from 'next/link'
import { useMemo, useState } from 'react'
import CategoryBadge from '@/app/components/CategoryBadge'
import type { CategoryKey } from '@/lib/categories'
import { alertPath, parkPath } from '@/lib/paths'

export interface MapParkItem {
  code: string
  name: string
  x: number | null
  y: number | null
  postedNow: number
  worst: CategoryKey
  counts: Record<CategoryKey, number>
  alerts: { id: string; title: string; category: CategoryKey }[]
  states?: string
  systemWide?: boolean
}

const W = 975
const H = 610
const MAX_R = 14.5
const MID = { x: 785, y: 195, w: 105, h: 110 }

const NAMES: Record<CategoryKey, string> = {
  closure: 'Park Closure',
  danger: 'Danger',
  caution: 'Caution',
  info: 'Information',
  other: 'Other',
}

const FILTER_CATS: { key: Exclude<CategoryKey, 'other'>; short: string }[] = [
  { key: 'closure', short: 'Closure' },
  { key: 'danger', short: 'Danger' },
  { key: 'caution', short: 'Caution' },
  { key: 'info', short: 'Info' },
]

/**
 * Equal-area category glyphs (■ ▲ ◆ ●) matched to circle area π·r², so color
 * is never the only cue and no category looks artificially smaller.
 */
function Mark({ kind, x, y, r, ...rest }: { kind: CategoryKey; x: number; y: number; r: number } & React.SVGProps<SVGPathElement>) {
  let d: string
  if (kind === 'closure') {
    const h = r * 0.886
    d = `M${x - h},${y - h}h${h * 2}v${h * 2}h${-h * 2}z`
  } else if (kind === 'danger') {
    // Equilateral triangle of area π·r² centered on its centroid.
    const halfW = r * 1.347
    const top = r * 1.555
    const bot = r * 0.778
    d = `M${x},${y - top}L${x + halfW},${y + bot}H${x - halfW}z`
  } else if (kind === 'caution') {
    // Diamond of area π·r² (half-diagonal = √(π/2)·r ≈ 1.253r).
    const a = r * 1.253
    d = `M${x},${y - a}L${x + a},${y}L${x},${y + a}L${x - a},${y}z`
  } else {
    d = `M${x - r},${y}a${r},${r} 0 1,0 ${r * 2},0a${r},${r} 0 1,0 ${-r * 2},0`
  }
  return <path d={d} {...rest} />
}

function activeCountFor(p: MapParkItem, cat: CategoryKey | 'all'): number {
  return cat === 'all' ? p.postedNow : p.counts[cat] ?? 0
}

function glyphKindFor(p: MapParkItem, cat: CategoryKey | 'all'): CategoryKey {
  return cat === 'all' ? p.worst : cat
}

function inMidAtlantic(x: number, y: number): boolean {
  return x >= MID.x && x <= MID.x + MID.w && y >= MID.y && y <= MID.y + MID.h
}

/**
 * Interactive US map of parks with alerts posted now.
 * Supports category filtering, Mid-Atlantic / DC corridor zoom, territories
 * chips, equal-area glyphs, hover tooltips, and click/tap Park Preview Cards.
 */
export default function ParkMap({
  parks,
  category: controlledCategory,
  onCategoryChange,
  showFilterBar = true,
  compact = false,
}: {
  parks: MapParkItem[]
  category?: CategoryKey | 'all'
  onCategoryChange?: (cat: CategoryKey | 'all') => void
  showFilterBar?: boolean
  compact?: boolean
}) {
  const [internalCategory, setInternalCategory] = useState<CategoryKey | 'all'>('all')
  const [zoomMidAtlantic, setZoomMidAtlantic] = useState(false)
  const [hoverCode, setHoverCode] = useState<string | null>(null)
  const [selectedCode, setSelectedCode] = useState<string | null>(null)

  const activeCategory = controlledCategory ?? internalCategory
  const setCategory = (cat: CategoryKey | 'all') => {
    if (onCategoryChange) onCategoryChange(cat)
    else setInternalCategory(cat)
  }

  const visible = useMemo(
    () =>
      parks
        .map((p) => ({
          ...p,
          displayCount: activeCountFor(p, activeCategory),
          displayKind: glyphKindFor(p, activeCategory),
        }))
        .filter((p) => p.displayCount > 0),
    [parks, activeCategory]
  )

  const plotted = useMemo(() => visible.filter((p): p is typeof p & { x: number; y: number } => p.x !== null && p.y !== null), [visible])
  const territories = useMemo(
    () => visible.filter((p) => p.x === null && !p.systemWide).sort((a, b) => b.displayCount - a.displayCount || a.name.localeCompare(b.name)),
    [visible]
  )
  const systemWide = useMemo(() => visible.filter((p) => p.systemWide), [visible])

  const midAtlanticCount = useMemo(() => plotted.filter((p) => inMidAtlantic(p.x, p.y)).length, [plotted])
  const isZoomed = zoomMidAtlantic && midAtlanticCount > 0

  const max = useMemo(() => Math.max(1, ...plotted.map((p) => p.displayCount)), [plotted])
  const radius = (v: number) => Math.max(3.5, Math.sqrt(v / max) * (compact ? 12.5 : MAX_R))

  const ordered = useMemo(
    () => [...plotted].sort((a, b) => b.displayCount - a.displayCount),
    [plotted]
  )

  const hovered = useMemo(() => plotted.find((p) => p.code === hoverCode) ?? null, [plotted, hoverCode])
  const selected = useMemo(() => visible.find((p) => p.code === selectedCode) ?? null, [visible, selectedCode])
  const sizes = [...new Set([1, Math.round(max / 3), max])].filter((v) => v >= 1)

  const totalAlertsVisible = visible.reduce((sum, p) => sum + p.displayCount, 0)

  // ViewBox geometry for Full US vs Mid-Atlantic zoom
  const vb = isZoomed ? MID : { x: 0, y: 0, w: W, h: H }
  const markerScale = isZoomed ? 0.24 : 1

  const tooltipLeftPct = hovered ? ((hovered.x - vb.x) / vb.w) * 100 : 0
  const tooltipTopPct = hovered ? ((hovered.y - vb.y) / vb.h) * 100 : 0

  return (
    <div>
      {/* Top toolbar: category filters (optional) + Mid-Atlantic zoom toggle */}
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        {showFilterBar ? (
          <div className="flex flex-wrap items-center gap-1.5 text-xs" role="group" aria-label="Filter map by alert category">
            <button
              type="button"
              onClick={() => setCategory('all')}
              className={
                activeCategory === 'all'
                  ? 'cursor-pointer border border-band bg-band px-2.5 py-1 font-semibold text-band-ink'
                  : 'btn-secondary !min-h-0 px-2.5 py-1 text-xs'
              }
            >
              All ({parks.length})
            </button>
            {FILTER_CATS.map(({ key, short }) => {
              const parkCount = parks.filter((p) => (p.counts[key] ?? 0) > 0).length
              const isAct = activeCategory === key
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => setCategory(isAct ? 'all' : key)}
                  className={
                    isAct
                      ? 'inline-flex cursor-pointer items-center gap-1.5 border border-band bg-band px-2.5 py-1 font-semibold text-band-ink'
                      : 'btn-secondary !min-h-0 gap-1.5 px-2.5 py-1 text-xs'
                  }
                >
                  <span className="inline-block h-2 w-2 shrink-0" style={{ background: `var(--cat-${key})` }} aria-hidden="true" />
                  <span>
                    {short} ({parkCount})
                  </span>
                </button>
              )
            })}
          </div>
        ) : (
          <p className="text-xs text-ink-muted tabular">
            {activeCategory === 'all'
              ? `${totalAlertsVisible.toLocaleString('en-US')} active alerts across ${visible.length.toLocaleString('en-US')} parks`
              : `${totalAlertsVisible.toLocaleString('en-US')} ${NAMES[activeCategory].toLowerCase()} alerts across ${visible.length.toLocaleString('en-US')} parks`}
          </p>
        )}

        {midAtlanticCount > 0 && (
          <button
            type="button"
            onClick={() => {
              setZoomMidAtlantic((z) => !z)
              setHoverCode(null)
            }}
            className={
              isZoomed
                ? 'cursor-pointer border border-band bg-band px-2.5 py-1 text-xs font-semibold text-band-ink'
                : 'btn-secondary !min-h-0 px-2.5 py-1 text-xs'
            }
          >
            {isZoomed ? '← Full US map' : `Zoom: Mid-Atlantic / DC (${midAtlanticCount})`}
          </button>
        )}
      </div>

      {/* Unified SVG viewport so base map and markers zoom seamlessly */}
      <div
        className="relative w-full overflow-hidden border border-rule/70 bg-paper/40"
        style={{ aspectRatio: isZoomed ? `${MID.w} / ${MID.h}` : `${W} / ${H}`, maxHeight: isZoomed ? '420px' : undefined }}
      >
        <svg
          viewBox={`${vb.x} ${vb.y} ${vb.w} ${vb.h}`}
          className="block h-full w-full"
          role="img"
          aria-label={
            isZoomed
              ? `Zoomed Mid-Atlantic and Washington DC map showing ${midAtlanticCount} parks with alerts posted now.`
              : `United States map showing ${plotted.length} parks with alerts posted now.`
          }
          onMouseLeave={() => setHoverCode(null)}
        >
          <image href="/maps/us-albers.svg" x={0} y={0} width={W} height={H} />

          {/* Subtle clickable zoom box over the Mid-Atlantic / DC corridor on Full US view */}
          {!isZoomed && midAtlanticCount >= 2 && (
            <g
              className="cursor-pointer"
              onClick={() => {
                setZoomMidAtlantic(true)
                setHoverCode(null)
              }}
            >
              <title>Click to zoom into Mid-Atlantic / DC parks</title>
              <rect
                x={MID.x}
                y={MID.y}
                width={MID.w}
                height={MID.h}
                fill="var(--band-accent)"
                fillOpacity={0.07}
                stroke="var(--band-accent)"
                strokeWidth={1.5}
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
                aria-label={`${p.name}: ${p.displayCount} ${activeCategory === 'all' ? 'active' : NAMES[activeCategory].toLowerCase()} alert${p.displayCount === 1 ? '' : 's'}. Select to preview.`}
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
                <Mark
                  kind={p.displayKind}
                  x={p.x}
                  y={p.y}
                  r={r}
                  fill={`var(--cat-${p.displayKind})`}
                  fillOpacity={isHov || isSel ? 1 : 0.86}
                  stroke="var(--surface)"
                  strokeWidth={1.5 * markerScale}
                />
              </g>
            )
          })}
        </svg>

        {hovered && (
          <div
            className={`pointer-events-none absolute z-10 -translate-y-full whitespace-nowrap border border-rule-strong bg-surface px-2.5 py-1 text-xs shadow-sm sm:text-sm ${
              tooltipLeftPct < 20 ? '-translate-x-2' : tooltipLeftPct > 80 ? '-translate-x-[calc(100%-0.5rem)]' : '-translate-x-1/2'
            }`}
            style={{
              left: `${Math.min(Math.max(tooltipLeftPct, 4), 96)}%`,
              top: `calc(${Math.min(Math.max(tooltipTopPct, 14), 94)}% - 12px)`,
            }}
          >
            <span className="font-semibold">{hovered.name}</span>
            {hovered.states && <span className="ml-1.5 font-mono text-[0.7rem] text-ink-muted">{hovered.states}</span>}{' '}
            <span className="tabular text-ink-muted">
              · {hovered.displayCount} {activeCategory === 'all' ? 'posted' : NAMES[activeCategory].toLowerCase()}
            </span>
          </div>
        )}
      </div>

      {/* Selected Park Preview Card (works cleanly on mobile tap and desktop click) */}
      {selected && (
        <div className="mt-3 border border-rule-strong bg-paper/65 p-3.5 sm:p-4" aria-live="polite">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <p className="flex flex-wrap items-baseline gap-x-2">
                <Link href={parkPath(selected.code)} className="font-display text-base font-bold no-underline hover:underline sm:text-lg">
                  {selected.name}
                </Link>
                {selected.states && (
                  <span className="font-mono text-xs text-ink-muted">{selected.states.replaceAll(',', ', ')}</span>
                )}
              </p>
              <p className="mt-0.5 text-xs text-ink-muted tabular">
                {selected.postedNow} active {selected.postedNow === 1 ? 'alert' : 'alerts'} posted now
              </p>
            </div>
            <div className="flex items-center gap-2">
              <Link href={parkPath(selected.code)} className="btn-primary !min-h-0 px-3 py-1.5 text-xs no-underline">
                Open park log →
              </Link>
              <button
                type="button"
                onClick={() => setSelectedCode(null)}
                aria-label="Close park preview"
                className="btn-secondary !min-h-0 px-2 py-1 text-xs"
              >
                ×
              </button>
            </div>
          </div>

          {selected.alerts.length > 0 && (
            <ul className="mt-3 divide-y divide-rule border-t border-rule pt-1 text-sm">
              {selected.alerts
                .filter((a) => activeCategory === 'all' || a.category === activeCategory)
                .slice(0, 4)
                .map((a) => (
                  <li key={a.id} className="flex items-baseline gap-2 py-1.5">
                    <span className="shrink-0">
                      <CategoryBadge category={a.category === 'info' ? 'Information' : a.category === 'closure' ? 'Park Closure' : a.category} />
                    </span>
                    <Link href={alertPath(selected.code, a.id)} className="truncate font-medium no-underline hover:underline">
                      {a.title}
                    </Link>
                  </li>
                ))}
            </ul>
          )}
        </div>
      )}

      {/* Legend */}
      <div className="mt-3 flex flex-wrap items-center justify-between gap-x-5 gap-y-2 text-xs text-ink-muted" aria-hidden="true">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5">
          {(['closure', 'danger', 'caution', 'info'] as const).map((k) => (
            <span key={k} className="flex items-center gap-1.5">
              <svg width={14} height={14} viewBox="0 0 16 16">
                <Mark kind={k} x={8} y={8} r={4.8} fill={`var(--cat-${k})`} />
              </svg>
              {NAMES[k]}
            </span>
          ))}
        </div>
        <span className="flex items-end gap-2">
          {sizes.map((v) => {
            const r = Math.min(11, radius(v) * 0.78)
            return (
              <span key={v} className="flex items-end gap-1">
                <svg width={r * 2 + 2} height={r * 2 + 2}>
                  <circle cx={r + 1} cy={r + 1} r={r} fill="none" stroke="var(--ink-muted)" />
                </svg>
                <span className="tabular">{v}</span>
              </span>
            )
          })}
          <span>alerts · click any park</span>
        </span>
      </div>

      {/* Territories & Outlying Units Inset Strip */}
      {territories.length > 0 && (
        <div className="mt-3 border-t border-rule pt-3">
          <p className="mb-1.5 text-[0.7rem] font-semibold uppercase tracking-wide text-ink-muted">
            Territories &amp; outlying units ({territories.length})
          </p>
          <div className="flex flex-wrap gap-1.5">
            {territories.map((p) => {
              const isSel = selectedCode === p.code
              return (
                <button
                  key={p.code}
                  type="button"
                  onClick={() => setSelectedCode((prev) => (prev === p.code ? null : p.code))}
                  className={
                    isSel
                      ? 'inline-flex cursor-pointer items-center gap-1.5 border border-band bg-band px-2 py-0.5 text-xs font-medium text-band-ink'
                      : 'inline-flex cursor-pointer items-center gap-1.5 border border-rule bg-paper px-2 py-0.5 text-xs text-ink transition-colors hover:border-rule-strong hover:bg-paper-raised'
                  }
                >
                  <svg width={10} height={10} viewBox="0 0 16 16" aria-hidden="true">
                    <Mark kind={p.displayKind} x={8} y={8} r={5} fill={`var(--cat-${p.displayKind})`} />
                  </svg>
                  <span>{p.name}</span>
                  <span className="tabular opacity-75">({p.displayCount})</span>
                </button>
              )
            })}
          </div>
        </div>
      )}

      {systemWide.length > 0 && (
        <p className="mt-2 text-xs text-ink-muted">
          System-wide:{' '}
          {systemWide.map((p, i) => (
            <span key={p.code}>
              <Link href={parkPath(p.code)} className="no-underline hover:underline">
                {p.name}
              </Link>{' '}
              <span className="tabular">({p.displayCount})</span>
              {i < systemWide.length - 1 ? ', ' : ''}
            </span>
          ))}
        </p>
      )}
    </div>
  )
}
