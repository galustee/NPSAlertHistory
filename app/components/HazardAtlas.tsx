'use client'

import Link from 'next/link'
import { useMemo, useState } from 'react'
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
const fmt = (n: number) => n.toLocaleString('en-US')

function monthShort(ym: string) {
  return new Date(ym + '-15T12:00:00Z').toLocaleDateString('en-US', { month: 'short', timeZone: 'UTC' })
}

/**
 * Linked Hazard × US Map × Seasonal Matrix:
 * - Select any hazard row (and optionally any month) to map every park hit across the year.
 * - Diagonal-sorted matrix below orders hazards by peak month (Jan -> Dec).
 */
export default function HazardAtlas({
  atlas,
  partialMonthNote,
}: {
  atlas: HazardAtlasData
  partialMonthNote?: string
}) {
  const sortedRows = useMemo(() => {
    return [...atlas.rows].sort((a, b) => {
      if (a.totalAlerts === 0 && b.totalAlerts === 0) return a.label.localeCompare(b.label)
      if (a.totalAlerts === 0) return 1
      if (b.totalAlerts === 0) return -1
      const peakA = a.byMonth.indexOf(Math.max(...a.byMonth))
      const peakB = b.byMonth.indexOf(Math.max(...b.byMonth))
      if (peakA !== peakB) return peakA - peakB
      return b.totalAlerts - a.totalAlerts
    })
  }, [atlas.rows])

  const defaultLabel = useMemo(() => {
    const withGeo = [...atlas.rows]
      .filter((r) => r.totalAlerts > 0)
      .sort((a, b) => b.totalParks - a.totalParks || b.totalAlerts - a.totalAlerts)
    return withGeo[0]?.label ?? sortedRows[0]?.label ?? ''
  }, [atlas.rows, sortedRows])

  const [selectedHazard, setSelectedHazard] = useState<string>(defaultLabel)
  const [selectedMonthIdx, setSelectedMonthIdx] = useState<number | null>(null)
  const [scale, setScale] = useState<'row' | 'global'>('row')
  const [hoverCode, setHoverCode] = useState<string | null>(null)

  const activeRow = useMemo(
    () => sortedRows.find((r) => r.label === selectedHazard) ?? sortedRows[0] ?? null,
    [sortedRows, selectedHazard]
  )

  const globalMax = useMemo(
    () => Math.max(1, ...atlas.rows.flatMap((r) => r.byMonth)),
    [atlas.rows]
  )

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

  const maxParkCount = useMemo(() => Math.max(1, ...activeParks.map((p) => p.count)), [activeParks])
  const radius = (v: number) => Math.max(3.8, Math.sqrt(v / maxParkCount) * 14)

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

  const searchHref = activeRow
    ? `/search?q=${encodeURIComponent(activeRow.search)}${activeMonthStr ? `&month=${activeMonthStr}` : ''}`
    : '/search'

  const tooltipLeftPct = hovered ? (hovered.x / W) * 100 : 0
  const tooltipTopPct = hovered ? (hovered.y / H) * 100 : 0

  return (
    <div className="space-y-4">
      {/* Linked US Hazard Map + Selected Hazard Breakdown */}
      {activeRow && (
        <div className="grid gap-4 border border-rule bg-surface p-4 sm:p-5 lg:grid-cols-[1.42fr_1fr] lg:items-start">
          <div>
            <div className="mb-2.5 flex flex-wrap items-baseline justify-between gap-2">
              <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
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
                  {fmt(activeAlertCount)} {activeAlertCount === 1 ? 'alert' : 'alerts'} · {fmt(activeParks.length)}{' '}
                  {activeParks.length === 1 ? 'park' : 'parks'}
                </span>
              </div>
              <Link href={searchHref} className="text-xs text-ink-muted no-underline hover:text-ink hover:underline">
                Search alerts →
              </Link>
            </div>

            <div className="relative w-full overflow-hidden border border-rule/70 bg-paper/40" style={{ aspectRatio: `${W} / ${H}` }}>
              <svg
                viewBox={`0 0 ${W} ${H}`}
                className="block h-full w-full"
                role="img"
                aria-label={`US map of ${plotted.length} parks with ${activeRow.label} alerts${activeMonthStr ? ` in ${monthShort(activeMonthStr)}` : ''}.`}
                onMouseLeave={() => setHoverCode(null)}
              >
                <image href="/maps/us-albers.svg" x={0} y={0} width={W} height={H} />
                {plotted.map((p) => {
                  const r = radius(p.count)
                  const isHov = hoverCode === p.code
                  return (
                    <Link key={p.code} href={parkPath(p.code)}>
                      <circle
                        cx={p.x}
                        cy={p.y}
                        r={r}
                        fill="var(--chart)"
                        fillOpacity={isHov ? 0.98 : 0.82}
                        stroke="var(--surface)"
                        strokeWidth={isHov ? 2 : 1.2}
                        className="cursor-pointer transition-opacity"
                        onMouseEnter={() => setHoverCode(p.code)}
                      />
                    </Link>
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
                    top: `calc(${Math.min(Math.max(tooltipTopPct, 14), 94)}% - 10px)`,
                  }}
                >
                  <span className="font-semibold">{hovered.name}</span>
                  {hovered.states && <span className="ml-1.5 font-mono text-[0.7rem] text-ink-muted">{hovered.states}</span>}{' '}
                  <span className="font-mono text-ink-muted tabular">· {hovered.count}</span>
                </div>
              )}
            </div>
          </div>

          <div className="flex flex-col gap-4">
            {/* Monthly sparkbar for selected hazard */}
            <div>
              <div className="mb-1.5 flex items-baseline justify-between font-mono text-[0.7rem] text-ink-muted">
                <span>Monthly curve</span>
                <span>{activeMonthStr ? monthShort(activeMonthStr) : 'Full year'}</span>
              </div>
              <div className="grid h-16 items-end gap-1 border-b border-rule pb-1" style={{ gridTemplateColumns: `repeat(${atlas.months.length}, minmax(0, 1fr))` }}>
                {atlas.months.map((m, i) => {
                  const v = activeRow.byMonth[i] ?? 0
                  const pct = v > 0 ? Math.max(10, Math.round((v / maxMonthVal) * 100)) : 0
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
                      <span
                        style={{ height: `${pct}%` }}
                        className={`block w-full transition-colors ${
                          isSel
                            ? 'bg-band-accent'
                            : selectedMonthIdx !== null
                              ? 'bg-chart/35 group-hover:bg-chart/75'
                              : 'bg-chart group-hover:bg-band-accent'
                        }`}
                      />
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

            {/* Top affected parks */}
            <div className="border-t border-rule pt-3">
              <p className="mb-2 font-mono text-[0.7rem] uppercase tracking-wide text-ink-muted">
                Most affected parks
              </p>
              {activeParks.length === 0 ? (
                <p className="text-xs text-ink-muted">No alerts recorded in this slice.</p>
              ) : (
                <ol className="space-y-1.5 text-sm">
                  {activeParks.slice(0, 6).map((p) => {
                    const barW = Math.max(8, Math.round((p.count / maxParkCount) * 100))
                    return (
                      <li key={p.code} className="flex items-center justify-between gap-2">
                        <div className="min-w-0 flex-1">
                          <Link href={parkPath(p.code)} className="block truncate text-xs font-medium no-underline hover:underline sm:text-[0.82rem]">
                            {p.name}
                          </Link>
                          <div className="mt-0.5 h-1.5 w-full bg-paper-raised">
                            <div className="h-full bg-chart/85" style={{ width: `${barW}%` }} />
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

      {/* Diagonal-sorted Seasonal Hazard Matrix */}
      <div>
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
          <span className="font-mono text-xs text-ink-muted">{partialMonthNote ?? ''}</span>
          <div role="group" aria-label="Heatmap color scale" className="inline-flex shrink-0 border border-rule bg-surface text-xs">
            <button
              type="button"
              aria-pressed={scale === 'row'}
              onClick={() => setScale('row')}
              className={`cursor-pointer px-2.5 py-1 font-medium transition-colors ${
                scale === 'row' ? 'bg-band text-band-ink' : 'text-ink-muted hover:text-ink'
              }`}
            >
              Peak per hazard
            </button>
            <button
              type="button"
              aria-pressed={scale === 'global'}
              onClick={() => setScale('global')}
              className={`cursor-pointer border-l border-rule px-2.5 py-1 font-medium transition-colors ${
                scale === 'global' ? 'bg-band text-band-ink' : 'text-ink-muted hover:text-ink'
              }`}
            >
              Absolute
            </button>
          </div>
        </div>

        <div className="overflow-x-auto border border-rule bg-surface py-3 sm:py-4">
          <table className="w-full min-w-[640px] border-collapse text-sm tabular">
            <thead>
              <tr>
                <th
                  scope="col"
                  className="sticky left-0 z-10 bg-surface py-1.5 pl-3 pr-3 text-left font-mono text-[0.7rem] font-medium uppercase tracking-wide text-ink-muted shadow-[1px_0_0_var(--rule)] sm:pl-4 sm:shadow-none"
                >
                  Hazard
                </th>
                {atlas.months.map((m, i) => (
                  <th key={m} scope="col" className="w-[6.6%] py-1.5 text-center font-mono text-xs font-normal text-ink-muted">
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
                <th scope="col" className="py-1.5 pl-3 pr-3 text-right font-mono text-[0.7rem] font-normal uppercase text-ink-muted sm:pr-4">
                  Total
                </th>
              </tr>
            </thead>
            <tbody>
              {sortedRows.map((row) => {
                const rowMax = Math.max(1, ...row.byMonth)
                const denom = scale === 'row' ? rowMax : globalMax
                const isRowSelected = activeRow?.label === row.label
                return (
                  <tr
                    key={row.label}
                    className={isRowSelected ? 'bg-paper-raised/55' : 'hover:bg-paper-raised/30'}
                  >
                    <th
                      scope="row"
                      className={`sticky left-0 z-10 whitespace-nowrap py-1 pl-3 pr-3 text-left text-xs shadow-[1px_0_0_var(--rule)] sm:pl-4 sm:text-sm sm:shadow-none ${
                        isRowSelected ? 'bg-paper-raised/85 font-semibold text-ink' : 'bg-surface font-medium text-ink'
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
                      const share = v / denom
                      const isCellActive = isRowSelected && selectedMonthIdx === i
                      const cellBg = v
                        ? `color-mix(in oklab, var(--chart) ${Math.round(18 + share * 78)}%, var(--surface))`
                        : undefined
                      const cellColor = share > 0.45 ? 'var(--chart-ink)' : v ? 'var(--ink)' : 'var(--ink-muted)'
                      return (
                        <td
                          key={atlas.months[i]}
                          title={`${row.label}, ${monthShort(atlas.months[i])}: ${v}`}
                          className="border border-surface p-0 text-center font-mono text-xs"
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
                              {v}
                            </button>
                          ) : (
                            <span className="block py-1" />
                          )}
                        </td>
                      )
                    })}
                    <td className="py-1 pl-3 pr-3 text-right font-mono text-xs text-ink-muted sm:pr-4">
                      {fmt(row.totalAlerts)}
                    </td>
                  </tr>
                )
              })}
              <tr className="border-t border-rule font-mono text-xs text-ink-muted">
                <th
                  scope="row"
                  className="sticky left-0 z-10 bg-surface py-1.5 pl-3 pr-3 text-left font-sans font-normal shadow-[1px_0_0_var(--rule)] sm:pl-4 sm:shadow-none"
                >
                  All new alerts
                </th>
                {atlas.totals.map((v, i) => (
                  <td key={atlas.months[i]} className="py-1.5 text-center">
                    {v}
                  </td>
                ))}
                <td className="py-1.5 pl-3 pr-3 text-right font-medium text-ink sm:pr-4">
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
