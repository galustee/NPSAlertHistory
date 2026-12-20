'use client'

import Link from 'next/link'
import { useEffect, useMemo, useState } from 'react'
import CategoryBadge from '@/app/components/CategoryBadge'
import type { CategoryKey } from '@/lib/categories'
import { alertPath, parkPath } from '@/lib/paths'

export type MapWindowKey = 'now' | 'd30' | 'm6' | 'yr1'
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
  windows: Record<MapWindowKey, CatQuad>
  byMonth: CatQuad[]
  nowAlerts: { id: string; title: string; category: CategoryKey }[]
  histAlerts: { id: string; title: string; category: CategoryKey; day: string }[]
}

const W = 975
const H = 610
const MAX_R = 13.5
const MID = { x: 785, y: 195, w: 105, h: 110 }

const NAMES: Record<CategoryKey, string> = {
  closure: 'Park Closure',
  danger: 'Danger',
  caution: 'Caution',
  info: 'Information',
  other: 'Other',
}

const WINDOW_LABELS: Record<MapWindowKey, string> = {
  now: 'Now',
  d30: '30d',
  m6: '6m',
  yr1: '1 yr',
}

const WINDOW_PROSE: Record<MapWindowKey, string> = {
  now: 'active now',
  d30: 'posted in last 30 days',
  m6: 'posted in last 6 months',
  yr1: 'posted this year',
}

function monthShort(ym: string): string {
  return new Date(ym + '-15T12:00:00Z').toLocaleDateString('en-US', { month: 'short', timeZone: 'UTC' })
}

function monthRangeQuery(ym: string): string {
  const [y, m] = ym.split('-').map(Number)
  const lastDay = new Date(Date.UTC(y, m, 0)).getUTCDate()
  return `from=${ym}-01&to=${ym}-${String(lastDay).padStart(2, '0')}`
}

export function quadForSlice(p: HistoricalMapParkItem, win: MapWindowKey, monthIdx: number | null): CatQuad {
  if (monthIdx !== null) return p.byMonth[monthIdx] ?? [0, 0, 0, 0]
  return p.windows[win]
}

export function countFromQuad(q: CatQuad, cat: CategoryKey | 'all'): number {
  if (cat === 'all') return q[0] + q[1] + q[2] + q[3]
  if (cat === 'closure') return q[0]
  if (cat === 'danger') return q[1]
  if (cat === 'caution') return q[2]
  if (cat === 'info') return q[3]
  return 0
}

function worstFromQuad(q: CatQuad): CategoryKey {
  if (q[0] > 0) return 'closure'
  if (q[1] > 0) return 'danger'
  if (q[2] > 0) return 'caution'
  return 'info'
}

function inMidAtlantic(x: number, y: number): boolean {
  return x >= MID.x && x <= MID.x + MID.w && y >= MID.y && y <= MID.y + MID.h
}

function Mark({
  kind,
  x,
  y,
  r,
  ...rest
}: { kind: CategoryKey; x: number; y: number; r: number } & React.SVGProps<SVGPathElement>) {
  let d: string
  if (kind === 'closure') {
    const h = r * 0.886
    d = `M${x - h},${y - h}h${h * 2}v${h * 2}h${-h * 2}z`
  } else if (kind === 'danger') {
    const halfW = r * 1.347
    const top = r * 1.555
    const bot = r * 0.778
    d = `M${x},${y - top}L${x + halfW},${y + bot}H${x - halfW}z`
  } else if (kind === 'caution') {
    const a = r * 1.253
    d = `M${x},${y - a}L${x + a},${y}L${x},${y + a}L${x - a},${y}z`
  } else {
    d = `M${x - r},${y}a${r},${r} 0 1,0 ${r * 2},0a${r},${r} 0 1,0 ${-r * 2},0`
  }
  return <path d={d} {...rest} />
}

/**
 * Interactive historical US alert atlas with Now / 30d / 6m / 1 yr windows,
 * a 12-month bar scrubber with play/pause seasonal animation, Mid-Atlantic
 * corridor zoom, equal-area category glyphs, and click/tap park previews.
 */
export default function HistoricalParkMap({
  parks,
  months,
  category,
  windowKey,
  onWindowChange,
  monthIdx,
  onMonthIdxChange,
}: {
  parks: HistoricalMapParkItem[]
  months: string[]
  category: CategoryKey | 'all'
  windowKey: MapWindowKey
  onWindowChange: (w: MapWindowKey) => void
  monthIdx: number | null
  onMonthIdxChange: (m: number | null) => void
}) {
  const [playing, setPlaying] = useState(false)
  const [zoomMidAtlantic, setZoomMidAtlantic] = useState(false)
  const [hoverCode, setHoverCode] = useState<string | null>(null)
  const [selectedCode, setSelectedCode] = useState<string | null>(null)

  const isPlaying = playing && monthIdx !== null

  // Step smoothly through months when Play is active.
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

  const visible = useMemo(() => {
    return parks
      .map((p) => {
        const q = quadForSlice(p, windowKey, monthIdx)
        const count = countFromQuad(q, category)
        const kind = category === 'all' ? worstFromQuad(q) : category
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

  // Keep marker sizing genuinely stable across all months during playback by using the global monthly max when scrubbing.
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
  const radius = (v: number) => (v <= 0 ? 0 : Math.max(2.2, Math.sqrt(v / max) * MAX_R))

  const ordered = useMemo(
    () => [...plotted].sort((a, b) => b.displayCount - a.displayCount),
    [plotted]
  )

  const hovered = useMemo(() => plotted.find((p) => p.code === hoverCode) ?? null, [plotted, hoverCode])
  const selected = useMemo(() => visible.find((p) => p.code === selectedCode) ?? null, [visible, selectedCode])
  const sizes = [...new Set([1, Math.round(max / 3), max])].filter((v) => v >= 1)

  const totalAlertsVisible = visible.reduce((sum, p) => sum + p.displayCount, 0)

  // Monthly totals for the 12-month scrubber sparkline (respects category filter!).
  const monthlyTotals = useMemo(() => {
    return months.map((_, i) =>
      parks.reduce((sum, p) => sum + countFromQuad(p.byMonth[i] ?? [0, 0, 0, 0], category), 0)
    )
  }, [parks, months, category])
  const maxMonthlyTotal = Math.max(1, ...monthlyTotals)

  const vb = isZoomed ? MID : { x: 0, y: 0, w: W, h: H }
  const markerScale = isZoomed ? 0.24 : 1

  const tooltipLeftPct = hovered ? ((hovered.x - vb.x) / vb.w) * 100 : 0
  const tooltipTopPct = hovered ? ((hovered.y - vb.y) / vb.h) * 100 : 0

  const activeMonthStr = monthIdx !== null ? months[monthIdx] : null
  const parkWord = visible.length === 1 ? 'park' : 'parks'
  const alertWord = totalAlertsVisible === 1 ? 'alert' : 'alerts'
  const sliceSummary = activeMonthStr
    ? `${totalAlertsVisible.toLocaleString('en-US')} ${category === 'all' ? alertWord : NAMES[category].toLowerCase()} in ${monthShort(activeMonthStr)} · ${visible.length} ${parkWord}`
    : `${totalAlertsVisible.toLocaleString('en-US')} ${category === 'all' ? '' : `${NAMES[category].toLowerCase()} `}${WINDOW_PROSE[windowKey]} · ${visible.length} ${parkWord}`

  // Alerts to show in the selected Park Preview Card for the current slice.
  const previewAlerts: HistoricalMapAlertItem[] = useMemo(() => {
    if (!selected) return []
    if (monthIdx === null && windowKey === 'now') {
      return selected.nowAlerts
        .filter((a) => category === 'all' || a.category === category)
        .slice(0, 4)
    }
    return selected.histAlerts
      .filter((a) => {
        if (category !== 'all' && a.category !== category) return false
        if (activeMonthStr && !a.day.startsWith(activeMonthStr)) return false
        return true
      })
      .slice(0, 4)
  }, [selected, monthIdx, windowKey, category, activeMonthStr])

  const selectedChangesHref = selected
    ? activeMonthStr
      ? `/changes?park=${selected.code}&${monthRangeQuery(activeMonthStr)}`
      : `/parks/${selected.code}`
    : '/parks'

  return (
    <div>
      {/* Top toolbar: time window switcher + Mid-Atlantic zoom */}
      <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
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
                {WINDOW_LABELS[w]}
              </button>
            )
          })}
        </div>

        <div className="flex flex-wrap items-center gap-2">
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
              {isZoomed ? '← Full US' : `Mid-Atlantic / DC (${midAtlanticCount})`}
            </button>
          )}
        </div>
      </div>

      <p className="mb-2 font-mono text-xs text-ink-muted tabular">{sliceSummary}</p>

      {/* US Albers SVG Map */}
      <div
        className="relative w-full overflow-hidden border border-rule/70 bg-paper/40"
        style={{ aspectRatio: isZoomed ? `${MID.w} / ${MID.h}` : `${W} / ${H}`, maxHeight: isZoomed ? '420px' : undefined }}
      >
        <svg
          viewBox={`${vb.x} ${vb.y} ${vb.w} ${vb.h}`}
          className="block h-full w-full"
          role="img"
          aria-label={`United States map showing ${sliceSummary}.`}
          onMouseLeave={() => setHoverCode(null)}
        >
          <image href="/maps/us-albers.svg" x={0} y={0} width={W} height={H} />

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
                <Mark
                  kind={p.displayKind}
                  x={p.x}
                  y={p.y}
                  r={r}
                  fill={`var(--cat-${p.displayKind})`}
                  fillOpacity={isHov || isSel ? 1 : 0.84}
                  stroke="var(--surface)"
                  strokeWidth={1.4 * markerScale}
                />
              </g>
            )
          })}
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
            {hovered.states && <span className="ml-1.5 font-mono text-[0.7rem] text-ink-muted">{hovered.states}</span>}{' '}
            <span className="font-mono text-ink-muted tabular">
              · {hovered.displayCount} {activeMonthStr ? `in ${monthShort(activeMonthStr)}` : ''}
            </span>
          </div>
        )}
      </div>

      {/* 12-Month Seasonal Playback Scrubber */}
      {months.length > 1 && (
        <div className="mt-3 border border-rule bg-paper/45 px-3 py-2.5">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={handleTogglePlay}
              aria-label={isPlaying ? 'Pause monthly playback' : 'Play alerts month by month'}
              className={`inline-flex h-8 shrink-0 cursor-pointer items-center gap-1.5 border px-2.5 font-mono text-xs font-medium transition-colors ${
                isPlaying
                  ? 'border-band bg-band text-band-ink'
                  : 'border-rule-strong bg-surface text-ink hover:bg-paper-raised'
              }`}
            >
              <span aria-hidden="true">{isPlaying ? '❚❚' : '▶'}</span>
              <span>{isPlaying ? 'Pause' : 'Play yr'}</span>
            </button>

            <div className="min-w-0 flex-1">
              <div
                className="grid h-8 items-end gap-1"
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
                      title={`${monthShort(m)}: ${v.toLocaleString('en-US')} ${v === 1 ? 'alert' : 'alerts'}`}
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
                                ? 'bg-chart/35 group-hover:bg-chart/75'
                                : 'bg-chart/75 group-hover:bg-band-accent'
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
                className="mt-1 grid font-mono text-[0.62rem] text-ink-muted"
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

      {/* Selected Park Preview Card */}
      {selected && (
        <div className="mt-3 border border-rule-strong bg-paper/65 p-3.5 sm:p-4" aria-live="polite">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <p className="flex flex-wrap items-baseline gap-x-2">
                <Link href={parkPath(selected.code)} className="text-base font-semibold no-underline hover:underline">
                  {selected.name}
                </Link>
                {selected.states && (
                  <span className="font-mono text-xs text-ink-muted">{selected.states.replaceAll(',', ', ')}</span>
                )}
              </p>
              <p className="mt-0.5 font-mono text-xs text-ink-muted tabular">
                {selected.displayCount} {selected.displayCount === 1 ? 'alert' : 'alerts'}{' '}
                {activeMonthStr ? `in ${monthShort(activeMonthStr)}` : WINDOW_PROSE[windowKey]}
              </p>
            </div>
            <div className="flex items-center gap-2">
              <Link href={selectedChangesHref} className="btn-primary !min-h-0 px-3 py-1.5 text-xs no-underline">
                {activeMonthStr ? `${monthShort(activeMonthStr)} log →` : 'Open park →'}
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

          {previewAlerts.length > 0 && (
            <ul className="mt-3 divide-y divide-rule border-t border-rule pt-1 text-sm">
              {previewAlerts.map((a) => (
                <li key={a.id} className="flex items-baseline gap-2 py-1.5">
                  <span className="shrink-0">
                    <CategoryBadge
                      category={
                        a.category === 'info'
                          ? 'Information'
                          : a.category === 'closure'
                            ? 'Park Closure'
                            : a.category
                      }
                    />
                  </span>
                  <Link href={alertPath(selected.code, a.id, a.title)} className="min-w-0 flex-1 truncate font-medium no-underline hover:underline">
                    {a.title}
                  </Link>
                  {a.day && <span className="shrink-0 font-mono text-[0.7rem] text-ink-muted tabular">{a.day.slice(5)}</span>}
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
          {category === 'all' && (
            <span className="font-mono text-[0.68rem] text-ink-muted/85">(most severe shown)</span>
          )}
        </div>
        <span className="flex items-end gap-2 font-mono text-[0.7rem]">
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
          <span>{sizes[sizes.length - 1] === 1 ? 'alert' : 'alerts'}</span>
        </span>
      </div>

      {/* Territories */}
      {territories.length > 0 && (
        <div className="mt-3 border-t border-rule pt-3">
          <p className="mb-1.5 font-mono text-[0.68rem] uppercase tracking-wide text-ink-muted">
            Territories &amp; outlying ({territories.length})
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
                  <span className="font-mono text-[0.7rem] tabular opacity-75">({p.displayCount})</span>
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
              <span className="font-mono tabular">({p.displayCount})</span>
              {i < systemWide.length - 1 ? ', ' : ''}
            </span>
          ))}
        </p>
      )}
    </div>
  )
}
