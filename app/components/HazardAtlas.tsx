'use client'

import Link from '@/app/components/Link'
import { useMemo, useState } from 'react'
import { useTrendsFilter } from '@/app/components/TrendsFilterContext'
import { circularPeakMonth } from '@/lib/data-science'
import { parkPath } from '@/lib/paths'

export interface HazardAtlasPark {
  code: string
  name: string
  total: number
  byMonth: number[]
  x: number | null
  y: number | null
  states?: string
}

export interface HazardAtlasRow {
  label: string
  search: string
  totalAlerts: number
  totalParks: number
  byMonth: number[]
  parks: HazardAtlasPark[]
}

export interface HazardAtlasData {
  months: string[]
  totals: number[]
  rows: HazardAtlasRow[]
}

const W = 975
const H = 610
const MAX_R = 14
const fmt = (n: number) => n.toLocaleString('en-US')

function monthShort(ym: string) {
  return new Date(ym + '-15T12:00:00Z').toLocaleDateString('en-US', { month: 'short', timeZone: 'UTC' })
}

function shortParkLabel(name: string): string {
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
    .replace(/Sequoia\s*&\s*Kings Canyon/i, 'Sequoia & Kings')
    .replace(/Great Smoky Mountains/i, 'Great Smoky Mtns')
    .trim()
}

/**
 * Frameless Albers USA proportional-symbol map paired with a peak-month-sorted
 * topic table. Shows all mapped NPS units as faint reference dots underneath so
 * empty regions never confuse "no alerts" with "no parks."
 */
export default function HazardAtlas({
  atlas,
  allParkCoords = [],
  partialMonthNote,
}: {
  atlas: HazardAtlasData
  allParkCoords?: { code: string; x: number; y: number }[]
  partialMonthNote?: string
}) {
  const sortedRows = useMemo(() => {
    return [...atlas.rows].sort((a, b) => {
      if (a.totalAlerts === 0 && b.totalAlerts === 0) return a.label.localeCompare(b.label)
      if (a.totalAlerts === 0) return 1
      if (b.totalAlerts === 0) return -1
      const peakA = circularPeakMonth(a.byMonth) ?? 12
      const peakB = circularPeakMonth(b.byMonth) ?? 12
      if (Math.abs(peakA - peakB) > 0.05) return peakA - peakB
      return b.totalAlerts - a.totalAlerts
    })
  }, [atlas.rows])

  const defaultLabel = useMemo(() => {
    const withGeo = [...atlas.rows]
      .filter((r) => r.totalAlerts > 0)
      .sort((a, b) => b.totalParks - a.totalParks || b.totalAlerts - a.totalAlerts)
    return withGeo[0]?.label ?? sortedRows[0]?.label ?? ''
  }, [atlas.rows, sortedRows])

  const filter = useTrendsFilter()
  const pinnedPark = filter?.park ?? null
  const [selectedHazard, setSelectedHazard] = useState<string>(defaultLabel)
  const [selectedMonthIdx, setSelectedMonthIdx] = useState<number | null>(null)
  const [scale, setScale] = useState<'share' | 'row' | 'global'>('share')
  const [hoverCode, setHoverCode] = useState<string | null>(null)

  const activeRow = useMemo(
    () => sortedRows.find((r) => r.label === selectedHazard) ?? sortedRows[0] ?? null,
    [sortedRows, selectedHazard]
  )

  const globalMax = useMemo(
    () => Math.max(1, ...atlas.rows.flatMap((r) => r.byMonth)),
    [atlas.rows]
  )

  const maxMonthlyShare = useMemo(() => {
    let best = 0.01
    for (const r of atlas.rows) {
      for (let i = 0; i < r.byMonth.length; i++) {
        const denom = atlas.totals[i] ?? 0
        if (denom > 0) best = Math.max(best, r.byMonth[i] / denom)
      }
    }
    return best
  }, [atlas.rows, atlas.totals])

  const activeParks = useMemo(() => {
    if (!activeRow) return []
    return activeRow.parks
      .map((p) => ({
        ...p,
        count: selectedMonthIdx === null ? p.total : p.byMonth[selectedMonthIdx] ?? 0,
      }))
      .filter((p) => p.count > 0)
      .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name))
  }, [activeRow, selectedMonthIdx])

  const plotted = useMemo(
    () => activeParks.filter((p): p is typeof p & { x: number; y: number } => p.x !== null && p.y !== null),
    [activeParks]
  )

  const globalHazardParkMax = useMemo(() => {
    if (!activeRow) return 1
    let best = 1
    for (const p of activeRow.parks) {
      for (const v of p.byMonth) {
        if (v > best) best = v
      }
    }
    return best
  }, [activeRow])

  const maxParkCount = useMemo(
    () => (selectedMonthIdx !== null ? globalHazardParkMax : Math.max(1, ...activeParks.map((p) => p.count))),
    [selectedMonthIdx, globalHazardParkMax, activeParks]
  )
  const radius = (v: number) => (v <= 0 ? 0 : Math.max(2.2, Math.sqrt(v / maxParkCount) * MAX_R))
  const sizeLegend = [...new Set([1, Math.round(maxParkCount / 3), maxParkCount])].filter((v) => v >= 1)

  // Direct labels on the top 4 non-overlapping parks so the map reads without hovering.
  const mapLabels = useMemo(() => {
    const boxes: { x0: number; x1: number; y0: number; y1: number }[] = []
    const out: { code: string; text: string; x: number; y: number; anchor: 'start' | 'end' }[] = []
    for (const p of plotted) {
      if (out.length >= 4) break
      const text = shortParkLabel(p.name)
      const r = radius(p.count)
      const w = text.length * 8.2 + 10
      const candidates: { x: number; y: number; anchor: 'start' | 'end' }[] = [
        { x: p.x + r + 5, y: p.y + 4, anchor: 'start' },
        { x: p.x - r - 5, y: p.y + 4, anchor: 'end' },
      ]
      for (const c of candidates) {
        const x0 = c.anchor === 'start' ? c.x : c.x - w
        const x1 = x0 + w
        if (x0 < 8 || x1 > W - 8) continue
        const y0 = c.y - 12
        const y1 = c.y + 4
        if (boxes.some((b) => !(x1 < b.x0 || x0 > b.x1 || y1 < b.y0 || y0 > b.y1))) continue
        boxes.push({ x0, x1, y0, y1 })
        out.push({ code: p.code, text, ...c })
        break
      }
    }
    return out
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [plotted, maxParkCount])

  const hovered = useMemo(
    () => plotted.find((p) => p.code === hoverCode) ?? null,
    [plotted, hoverCode]
  )

  const activeMonthStr = selectedMonthIdx !== null ? atlas.months[selectedMonthIdx] : null
  const activeAlertCount = activeRow
    ? selectedMonthIdx === null
      ? activeRow.totalAlerts
      : activeRow.byMonth[selectedMonthIdx] ?? 0
    : 0
  const maxMonthVal = activeRow ? Math.max(1, ...activeRow.byMonth) : 1
  const maxBarPark = Math.max(1, ...activeParks.map((p) => p.count))

  const searchHref = activeRow
    ? `/search?q=${encodeURIComponent(activeRow.search)}${activeMonthStr ? `&month=${activeMonthStr}` : ''}`
    : '/search'

  const tooltipLeftPct = hovered ? (hovered.x / W) * 100 : 0
  const tooltipTopPct = hovered ? (hovered.y / H) * 100 : 0

  return (
    <div className="space-y-6">
      {activeRow && (
        <div className="grid gap-6 lg:grid-cols-[1.52fr_1fr] lg:items-start">
          <div>
            <div className="mb-2 flex flex-wrap items-baseline justify-between gap-2">
              <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-1">
                <h3 className="text-base font-semibold">{activeRow.label}</h3>
                {activeMonthStr && (
                  <button
                    type="button"
                    onClick={() => setSelectedMonthIdx(null)}
                    className="inline-flex cursor-pointer items-center gap-1 border border-band bg-band px-1.5 py-0.5 font-mono text-[0.7rem] text-band-ink"
                  >
                    {monthShort(activeMonthStr)} ×
                  </button>
                )}
                <span className="font-mono text-xs text-ink-muted tabular">
                  {fmt(activeAlertCount)} {activeAlertCount === 1 ? 'alert' : 'alerts'}, {fmt(activeParks.length)}{' '}
                  {activeParks.length === 1 ? 'park' : 'parks'}
                </span>
              </div>
              <Link href={searchHref} className="text-xs font-medium text-ink-muted no-underline hover:text-ink hover:underline">
                Search alerts →
              </Link>
            </div>

            <div className="relative w-full" style={{ aspectRatio: `${W} / ${H}` }}>
              <svg
                viewBox={`0 0 ${W} ${H}`}
                className="block h-full w-full"
                role="img"
                aria-label={`US map of ${plotted.length} parks with ${activeRow.label} alerts${activeMonthStr ? ` in ${monthShort(activeMonthStr)}` : ''}.`}
                onMouseLeave={() => setHoverCode(null)}
              >
                <image href="/maps/us-albers.svg" x={0} y={0} width={W} height={H} />

                {/* All mapped NPS units as faint reference dots so empty regions read honestly */}
                {allParkCoords.map((pt) => (
                  <circle
                    key={`ref-${pt.code}`}
                    cx={pt.x}
                    cy={pt.y}
                    r={1.45}
                    fill="var(--ink-muted)"
                    fillOpacity={0.28}
                    pointerEvents="none"
                  />
                ))}

                {plotted.map((p) => {
                  const r = radius(p.count)
                  const isHov = hoverCode === p.code
                  const isPinned = pinnedPark === p.code
                  return (
                    <Link key={p.code} href={parkPath(p.code)}>
                      {isPinned && (
                        <circle
                          cx={p.x}
                          cy={p.y}
                          r={r + 4}
                          fill="none"
                          stroke="var(--band-accent)"
                          strokeWidth={2.4}
                          pointerEvents="none"
                        />
                      )}
                      <circle
                        cx={p.x}
                        cy={p.y}
                        r={r}
                        fill="var(--chart)"
                        fillOpacity={isHov || isPinned ? 0.98 : 0.78}
                        stroke="var(--paper)"
                        strokeWidth={isHov ? 2.2 : 1.1}
                        className="cursor-pointer transition-opacity"
                        onMouseEnter={() => setHoverCode(p.code)}
                      />
                    </Link>
                  )
                })}

                {mapLabels.map((l) => (
                  <text
                    key={`lbl-${l.code}`}
                    x={l.x}
                    y={l.y}
                    textAnchor={l.anchor}
                    fontSize={13.5}
                    fontWeight={600}
                    fill="var(--ink)"
                    style={{ paintOrder: 'stroke', stroke: 'var(--paper-raised)', strokeWidth: 3.5, strokeLinejoin: 'round' }}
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
                    top: `calc(${Math.min(Math.max(tooltipTopPct, 14), 94)}% - 10px)`,
                  }}
                >
                  <span className="font-semibold">{hovered.name}</span>
                  {hovered.states && <span className="ml-1.5 font-mono text-[0.7rem] text-ink-muted">{hovered.states}</span>}{' '}
                  <span className="font-mono text-ink-muted tabular">· {hovered.count}</span>
                </div>
              )}
            </div>

            <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2 font-mono text-[0.68rem] text-ink-muted">
              {allParkCoords.length > 0 ? (
                <span className="inline-flex items-center gap-1.5">
                  <span className="inline-block h-1.5 w-1.5 rounded-full bg-ink-muted/45" aria-hidden="true" />
                  {fmt(allParkCoords.length)} NPS units
                </span>
              ) : (
                <span />
              )}
              <span className="flex items-center gap-2.5" aria-hidden="true">
                {sizeLegend.map((v) => {
                  const r = Math.min(9.5, radius(v) * 0.72)
                  return (
                    <span key={v} className="flex items-end gap-1">
                      <svg width={r * 2 + 2} height={r * 2 + 2}>
                        <circle cx={r + 1} cy={r + 1} r={r} fill="none" stroke="var(--ink-muted)" />
                      </svg>
                      <span className="tabular">{v}</span>
                    </span>
                  )
                })}
                <span>{maxParkCount === 1 ? 'alert' : 'alerts'}</span>
              </span>
            </div>
          </div>

          <div className="flex flex-col gap-5 lg:pt-7">
            <div>
              <div className="mb-1.5 flex items-baseline justify-between font-mono text-[0.7rem] text-ink-muted">
                <span>By month</span>
                <span>{activeMonthStr ? monthShort(activeMonthStr) : `Peak ${maxMonthVal}`}</span>
              </div>
              <div
                className="grid h-16 items-end gap-1 border-b border-rule-strong"
                style={{ gridTemplateColumns: `repeat(${atlas.months.length}, minmax(0, 1fr))` }}
              >
                {atlas.months.map((m, i) => {
                  const v = activeRow.byMonth[i] ?? 0
                  const pct = v > 0 ? (v / maxMonthVal) * 100 : 0
                  const isSel = selectedMonthIdx === i
                  return (
                    <button
                      key={m}
                      type="button"
                      disabled={v === 0}
                      onClick={() => setSelectedMonthIdx((prev) => (prev === i ? null : i))}
                      title={`${monthShort(m)}: ${v}`}
                      className={`group flex h-full flex-col items-center justify-end ${v > 0 ? 'cursor-pointer' : 'cursor-default'}`}
                    >
                      {v > 0 ? (
                        <span
                          style={{ height: `${pct}%`, minHeight: '2px' }}
                          className={`block w-full transition-colors ${
                            isSel
                              ? 'bg-band-accent'
                              : selectedMonthIdx !== null
                                ? 'bg-chart/35 group-hover:bg-chart/75'
                                : 'bg-chart group-hover:bg-band-accent'
                          }`}
                        />
                      ) : (
                        <span className="block h-0 w-full" aria-hidden="true" />
                      )}
                    </button>
                  )
                })}
              </div>
              <div className="mt-1 grid font-mono text-[0.62rem] text-ink-muted" style={{ gridTemplateColumns: `repeat(${atlas.months.length}, minmax(0, 1fr))` }}>
                {atlas.months.map((m, i) => (
                  <span key={m} className={`text-center ${selectedMonthIdx === i ? 'font-semibold text-ink' : ''}`}>
                    {monthShort(m).slice(0, 1)}
                  </span>
                ))}
              </div>
            </div>

            <div className="border-t border-rule pt-3">
              <p className="mb-2 font-mono text-[0.7rem] text-ink-muted">Most alerts</p>
              {activeParks.length === 0 ? (
                <p className="text-xs text-ink-muted">None in this slice.</p>
              ) : (
                <ol className="space-y-1.5 text-sm">
                  {activeParks.slice(0, 6).map((p) => {
                    const barW = (p.count / maxBarPark) * 100
                    return (
                      <li key={p.code} className="flex items-center justify-between gap-2">
                        <div className="min-w-0 flex-1">
                          <Link href={parkPath(p.code)} className="block truncate text-xs font-medium no-underline hover:underline sm:text-[0.82rem]">
                            {p.name}
                          </Link>
                          <div className="mt-0.5 h-1.5 w-full bg-paper-raised">
                            <div className="h-full bg-chart/85" style={{ width: `${barW}%`, minWidth: '2px' }} />
                          </div>
                        </div>
                        <span className="w-7 shrink-0 text-right font-mono text-xs text-ink-muted tabular">
                          {p.count}
                        </span>
                      </li>
                    )
                  })}
                </ol>
              )}
            </div>
          </div>
        </div>
      )}

      <div>
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
          <span className="font-mono text-xs text-ink-muted">
            Sorted by peak month{partialMonthNote ? ` · ${partialMonthNote}` : ''}
          </span>
          <div role="group" aria-label="Table color scale" className="inline-flex shrink-0 border border-rule bg-surface text-xs">
            {(
              [
                ['share', 'Share of month'],
                ['row', 'Topic peak'],
                ['global', 'Count'],
              ] as const
            ).map(([k, label], idx) => (
              <button
                key={k}
                type="button"
                aria-pressed={scale === k}
                onClick={() => setScale(k)}
                className={`cursor-pointer px-2.5 py-1 font-medium transition-colors ${idx > 0 ? 'border-l border-rule' : ''} ${
                  scale === k ? 'bg-band text-band-ink' : 'text-ink-muted hover:text-ink'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        <div className="overflow-x-auto border-y border-rule">
          <table className="w-full min-w-[640px] border-collapse text-sm tabular">
            <thead>
              <tr className="border-b border-rule">
                <th
                  scope="col"
                  className="sticky left-0 z-10 bg-paper py-2 pr-3 text-left font-mono text-[0.7rem] font-medium uppercase tracking-wide text-ink-muted"
                >
                  Topic
                </th>
                {atlas.months.map((m, i) => (
                  <th key={m} scope="col" className="w-[6.6%] py-2 text-center font-mono text-xs font-normal text-ink-muted">
                    <button
                      type="button"
                      onClick={() => setSelectedMonthIdx((prev) => (prev === i ? null : i))}
                      className={`cursor-pointer px-1 transition-colors hover:text-ink ${
                        selectedMonthIdx === i ? 'font-semibold text-ink underline decoration-chart decoration-2 underline-offset-4' : ''
                      }`}
                    >
                      {monthShort(m)}
                    </button>
                  </th>
                ))}
                <th scope="col" className="py-2 pl-3 text-right font-mono text-[0.7rem] font-normal uppercase text-ink-muted">
                  Total
                </th>
              </tr>
            </thead>
            <tbody>
              {sortedRows.filter((row) => row.totalAlerts > 0).map((row) => {
                const rowMax = Math.max(1, ...row.byMonth)
                const isRowSelected = activeRow?.label === row.label
                return (
                  <tr
                    key={row.label}
                    className={isRowSelected ? 'bg-paper-raised/65' : 'hover:bg-paper-raised/35'}
                  >
                    <th
                      scope="row"
                      className={`sticky left-0 z-10 whitespace-nowrap py-1 pr-3 text-left text-xs sm:text-sm ${
                        isRowSelected ? 'bg-paper-raised/85 font-semibold text-ink' : 'bg-paper font-medium text-ink'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedHazard(row.label)
                          setHoverCode(null)
                        }}
                        className="flex w-full cursor-pointer items-center gap-1.5 text-left"
                      >
                        <span
                          aria-hidden="true"
                          className={`inline-block h-2 w-1 shrink-0 ${isRowSelected ? 'bg-chart' : 'bg-transparent'}`}
                        />
                        <span>{row.label}</span>
                      </button>
                    </th>
                    {row.byMonth.map((v, i) => {
                      const monthTotal = atlas.totals[i] ?? 0
                      const pctOfMonth = monthTotal > 0 ? v / monthTotal : 0
                      const share =
                        scale === 'share'
                          ? pctOfMonth / maxMonthlyShare
                          : scale === 'row'
                            ? v / rowMax
                            : v / globalMax
                      const isCellActive = isRowSelected && selectedMonthIdx === i
                      const cellBg = v
                        ? `color-mix(in oklab, var(--chart) ${Math.round(14 + share * 80)}%, var(--paper))`
                        : undefined
                      const cellColor = share > 0.48 ? 'var(--chart-ink)' : v ? 'var(--ink)' : 'var(--ink-muted)'
                      const cellLabel =
                        scale === 'share'
                          ? `${Math.round(pctOfMonth * 100)}%`
                          : String(v)
                      return (
                        <td
                          key={atlas.months[i]}
                          title={`${row.label}, ${monthShort(atlas.months[i])}: ${v} of ${monthTotal} alerts (${monthTotal > 0 ? Math.round(pctOfMonth * 100) : 0}%)`}
                          className="border border-paper p-0 text-center font-mono text-xs"
                          style={{ background: cellBg, color: cellColor }}
                        >
                          {v > 0 ? (
                            <button
                              type="button"
                              onClick={() => {
                                setSelectedHazard(row.label)
                                setSelectedMonthIdx((prev) => (isRowSelected && prev === i ? null : i))
                                setHoverCode(null)
                              }}
                              className={`block w-full cursor-pointer py-1 text-inherit ${
                                isCellActive ? 'outline outline-2 -outline-offset-2 outline-band-accent' : 'hover:outline hover:outline-2 hover:-outline-offset-2 hover:outline-band-accent'
                              }`}
                            >
                              {cellLabel}
                            </button>
                          ) : (
                            <span className="block py-1" />
                          )}
                        </td>
                      )
                    })}
                    <td className="py-1 pl-3 text-right font-mono text-xs text-ink-muted">
                      {fmt(row.totalAlerts)}
                    </td>
                  </tr>
                )
              })}
              <tr className="border-t border-rule font-mono text-xs text-ink-muted">
                <th
                  scope="row"
                  className="sticky left-0 z-10 bg-paper py-2 pr-3 text-left font-sans font-normal"
                >
                  All new alerts
                </th>
                {atlas.totals.map((v, i) => (
                  <td key={atlas.months[i]} className="py-2 text-center">
                    {v}
                  </td>
                ))}
                <td className="py-2 pl-3 text-right font-medium text-ink">
                  {fmt(atlas.totals.reduce((a, b) => a + b, 0))}
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>
    </div>
  )
}
