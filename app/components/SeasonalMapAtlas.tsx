'use client'

import Link from '@/app/components/Link'
import { useMemo, useState } from 'react'
import type { HazardAtlasData, HazardAtlasRow } from '@/app/components/HazardAtlas'
import { useTrendsFilter } from '@/app/components/TrendsFilterContext'
import { parkPath } from '@/lib/paths'

const W = 975
const H = 610
const CORE_TOPICS = ['Snow', 'Ice', 'Flooding', 'Fire', 'Smoke', 'Heat']
const fmt = (n: number) => n.toLocaleString('en-US')

const SEASONS = [
  { key: 'winter', label: 'Winter', sub: 'Dec–Feb', months: new Set(['12', '01', '02']) },
  { key: 'spring', label: 'Spring', sub: 'Mar–May', months: new Set(['03', '04', '05']) },
  { key: 'summer', label: 'Summer', sub: 'Jun–Aug', months: new Set(['06', '07', '08']) },
  { key: 'fall', label: 'Fall', sub: 'Sep–Nov', months: new Set(['09', '10', '11']) },
] as const

const TOPIC_COLOR: Record<string, string> = {
  Snow: 'var(--viz-down)',
  Ice: 'var(--viz-down)',
  Flooding: 'var(--cat-info)',
  Fire: 'var(--viz-up)',
  Smoke: 'var(--viz-neutral)',
  Heat: 'var(--viz-up)',
}

function colorForTopic(label: string): string {
  return TOPIC_COLOR[label] ?? 'var(--chart)'
}

function monthShort(ym: string) {
  return new Date(ym + '-15T12:00:00Z').toLocaleDateString('en-US', { month: 'short', timeZone: 'UTC' })
}

interface PlottedDot {
  code: string
  name: string
  states?: string
  x: number
  y: number
  count: number
}

interface HoveredInfo {
  topic: string
  slice: string
  park: PlottedDot
}

/**
 * Small-multiple Albers USA dot-density map plate:
 * - Default view (`Seasons`): 6 weather topics × 4 seasons (Winter, Spring,
 *   Summer, Fall) so readers see geographic shifts across the real US without
 *   discarding longitude into flat latitude bands or blurring sparse park dots.
 * - Detail view (`By month`): expands any single topic into a 4×3 grid of
 *   12 monthly US maps scaled to that topic's peak single-month park count.
 */
export default function SeasonalMapAtlas({
  atlas,
  allParkCoords = [],
  partialMonthNote,
}: {
  atlas: HazardAtlasData
  allParkCoords?: { code: string; x: number; y: number }[]
  partialMonthNote?: string
}) {
  const filter = useTrendsFilter()
  const pinnedPark = filter?.park ?? null

  const [view, setView] = useState<'seasons' | 'months'>('seasons')
  const [showAll, setShowAll] = useState(false)
  const [monthTopicLabel, setMonthTopicLabel] = useState<string>('')
  const [hovered, setHovered] = useState<HoveredInfo | null>(null)

  const coreRows = useMemo(() => {
    const byLabel = new Map(atlas.rows.map((r) => [r.label, r]))
    const picked = CORE_TOPICS.map((name) => byLabel.get(name)).filter(
      (r): r is HazardAtlasRow => r !== undefined && r.totalAlerts > 0
    )
    if (picked.length >= 3) return picked
    return atlas.rows.filter((r) => r.totalAlerts > 0).slice(0, 6)
  }, [atlas.rows])

  const allActiveRows = useMemo(() => atlas.rows.filter((r) => r.totalAlerts > 0), [atlas.rows])
  const hasMore = allActiveRows.length > coreRows.length
  const shownRows = showAll ? allActiveRows : coreRows

  const activeMonthRow = useMemo(() => {
    if (monthTopicLabel) {
      const found = allActiveRows.find((r) => r.label === monthTopicLabel)
      if (found) return found
    }
    return coreRows[0] ?? allActiveRows[0] ?? null
  }, [monthTopicLabel, allActiveRows, coreRows])

  // Encode all mapped NPS units once as a lightweight vector data URI so 24–48
  // small-multiple maps don't inject ~10,000 duplicate <circle> DOM nodes.
  const refDotsUri = useMemo(() => {
    if (allParkCoords.length === 0) return null
    const circles = allParkCoords
      .map((p) => `<circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="5"/>`)
      .join('')
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}"><g fill="#5c584f" fill-opacity="0.24">${circles}</g></svg>`
    return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`
  }, [allParkCoords])

  const seasonMonthIndices = useMemo(() => {
    return SEASONS.map((s) =>
      atlas.months
        .map((ym, i) => (s.months.has(ym.slice(5, 7)) ? i : -1))
        .filter((i) => i >= 0)
    )
  }, [atlas.months])

  if (allActiveRows.length === 0) {
    return (
      <div className="border border-rule bg-surface p-5 text-sm text-ink-muted">
        Not enough geolocated alerts to draw seasonal maps.
      </div>
    )
  }

  const seasonDotsForRow = (row: HazardAtlasRow) => {
    const slices = SEASONS.map((season, si) => {
      const idxs = seasonMonthIndices[si]
      let totalAlerts = 0
      let totalParks = 0
      const plotted: PlottedDot[] = []
      for (const p of row.parks) {
        let sum = 0
        for (const mi of idxs) sum += p.byMonth[mi] ?? 0
        if (sum <= 0) continue
        totalAlerts += sum
        totalParks++
        if (p.x !== null && p.y !== null) {
          plotted.push({ code: p.code, name: p.name, states: p.states, x: p.x, y: p.y, count: sum })
        }
      }
      plotted.sort((a, b) => a.count - b.count)
      return { season, totalAlerts, totalParks, plotted }
    })
    const maxPark = Math.max(1, ...slices.flatMap((s) => s.plotted.map((p) => p.count)))
    return { slices, maxPark }
  }

  const monthDotsForRow = (row: HazardAtlasRow) => {
    const slices = atlas.months.map((ym, mi) => {
      let totalAlerts = 0
      let totalParks = 0
      const plotted: PlottedDot[] = []
      for (const p of row.parks) {
        const v = p.byMonth[mi] ?? 0
        if (v <= 0) continue
        totalAlerts += v
        totalParks++
        if (p.x !== null && p.y !== null) {
          plotted.push({ code: p.code, name: p.name, states: p.states, x: p.x, y: p.y, count: v })
        }
      }
      plotted.sort((a, b) => a.count - b.count)
      return { ym, label: monthShort(ym), totalAlerts, totalParks, plotted }
    })
    const maxPark = Math.max(1, ...slices.flatMap((s) => s.plotted.map((p) => p.count)))
    return { slices, maxPark }
  }

  const renderMiniMap = ({
    topic,
    sliceLabel,
    plotted,
    maxPark,
    color,
    ariaLabel,
  }: {
    topic: string
    sliceLabel: string
    plotted: PlottedDot[]
    maxPark: number
    color: string
    ariaLabel: string
  }) => {
    const rFor = (v: number) => Math.max(11.5, Math.sqrt(v / maxPark) * 33)
    return (
      <svg
        viewBox={`0 0 ${W} ${H}`}
        className="block h-auto w-full"
        role="img"
        aria-label={ariaLabel}
        onMouseLeave={() => setHovered(null)}
      >
        <image href="/maps/us-albers.svg" x={0} y={0} width={W} height={H} />
        {refDotsUri && <image href={refDotsUri} x={0} y={0} width={W} height={H} />}
        {plotted.map((p) => {
          const r = rFor(p.count)
          const isPinned = pinnedPark === p.code
          const isHov = hovered?.topic === topic && hovered.slice === sliceLabel && hovered.park.code === p.code
          return (
            <Link key={p.code} href={parkPath(p.code)}>
              {isPinned && (
                <circle
                  cx={p.x}
                  cy={p.y}
                  r={r + 12}
                  fill="none"
                  stroke="var(--band-accent)"
                  strokeWidth={9}
                  pointerEvents="none"
                />
              )}
              <circle
                cx={p.x}
                cy={p.y}
                r={r}
                fill={color}
                fillOpacity={isHov || isPinned ? 0.96 : 0.6}
                stroke={isHov ? 'var(--ink)' : 'var(--paper-raised)'}
                strokeWidth={isHov ? 7 : 2}
                className="cursor-pointer transition-opacity"
                onMouseEnter={() => setHovered({ topic, slice: sliceLabel, park: p })}
              >
                <title>
                  {topic} · {sliceLabel} · {p.name}: {p.count} {p.count === 1 ? 'alert' : 'alerts'}
                </title>
              </circle>
            </Link>
          )
        })}
      </svg>
    )
  }

  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="min-h-5 font-mono text-xs tabular" aria-live="polite">
          {hovered ? (
            <span className="flex flex-wrap items-center gap-x-2 text-ink">
              <strong className="font-sans font-semibold">{hovered.park.name}</strong>
              {hovered.park.states && <span className="text-ink-muted">{hovered.park.states}</span>}
              <span aria-hidden="true" className="text-ink-muted">·</span>
              <span>
                {hovered.topic}, {hovered.slice}
              </span>
              <span aria-hidden="true" className="text-ink-muted">·</span>
              <span>
                {hovered.park.count} {hovered.park.count === 1 ? 'alert' : 'alerts'}
              </span>
            </span>
          ) : (
            <span className="text-ink-muted">
              {view === 'seasons'
                ? 'One row per topic, scaled to its own seasonal peak'
                : `${activeMonthRow?.label ?? ''} by month, scaled to peak month`}
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {view === 'seasons' && hasMore && (
            <button
              type="button"
              onClick={() => setShowAll((v) => !v)}
              className="cursor-pointer border border-rule bg-paper px-2.5 py-1 text-xs font-medium text-ink-muted transition-colors hover:border-rule-strong hover:text-ink"
            >
              {showAll ? `Weather (${coreRows.length})` : `All (${allActiveRows.length})`}
            </button>
          )}
          <div role="group" aria-label="Map layout" className="inline-flex border border-rule bg-paper text-xs">
            <button
              type="button"
              aria-pressed={view === 'seasons'}
              onClick={() => {
                setView('seasons')
                setHovered(null)
              }}
              className={`cursor-pointer px-2.5 py-1 font-medium transition-colors ${
                view === 'seasons' ? 'bg-band text-band-ink' : 'text-ink-muted hover:text-ink'
              }`}
            >
              4 seasons
            </button>
            <button
              type="button"
              aria-pressed={view === 'months'}
              onClick={() => {
                if (!monthTopicLabel && coreRows[0]) setMonthTopicLabel(coreRows[0].label)
                setView('months')
                setHovered(null)
              }}
              className={`cursor-pointer border-l border-rule px-2.5 py-1 font-medium transition-colors ${
                view === 'months' ? 'bg-band text-band-ink' : 'text-ink-muted hover:text-ink'
              }`}
            >
              12 months
            </button>
          </div>
        </div>
      </div>

      {view === 'seasons' ? (
        <div>
          {/* Desktop season column headers */}
          <div className="hidden gap-x-4 pb-2 md:grid md:grid-cols-[136px_repeat(4,minmax(0,1fr))]">
            <div />
            {SEASONS.map((s) => (
              <div key={s.key} className="flex items-baseline gap-1.5 font-mono text-[0.68rem] text-ink-muted">
                <span className="font-sans text-xs font-semibold text-ink">{s.label}</span>
                <span>{s.sub}</span>
              </div>
            ))}
          </div>

          <div className="divide-y divide-rule border-y border-rule">
            {shownRows.map((row) => {
              const color = colorForTopic(row.label)
              const { slices, maxPark } = seasonDotsForRow(row)
              return (
                <div
                  key={row.label}
                  className="grid gap-x-4 gap-y-2 py-2 md:grid-cols-[136px_repeat(4,minmax(0,1fr))] md:items-center"
                >
                  <div className="flex items-baseline justify-between gap-2 md:block">
                    <button
                      type="button"
                      onClick={() => {
                        setMonthTopicLabel(row.label)
                        setView('months')
                        setHovered(null)
                      }}
                      className="inline-flex cursor-pointer items-center gap-1.5 text-left text-sm font-semibold text-ink hover:underline"
                    >
                      <span
                        className="inline-block h-2.5 w-2.5 shrink-0 rounded-full"
                        style={{ background: color }}
                        aria-hidden="true"
                      />
                      <span>{row.label}</span>
                    </button>
                    <p className="font-mono text-[0.68rem] text-ink-muted tabular md:mt-0.5 md:pl-4">
                      {fmt(row.totalAlerts)} {row.totalAlerts === 1 ? 'alert' : 'alerts'} · {fmt(row.totalParks)}{' '}
                      {row.totalParks === 1 ? 'park' : 'parks'}
                    </p>
                  </div>

                  <div className="grid grid-cols-2 gap-x-4 gap-y-2 sm:grid-cols-4 md:contents">
                    {slices.map(({ season, totalAlerts, totalParks, plotted }) => (
                      <div key={season.key} className="min-w-0">
                        <div className="mb-0.5 flex items-baseline gap-1.5 font-mono text-[0.62rem] text-ink-muted md:hidden">
                          <span className="font-sans font-semibold text-ink">{season.label}</span>
                          <span>{season.sub}</span>
                        </div>
                        {renderMiniMap({
                          topic: row.label,
                          sliceLabel: season.label,
                          plotted,
                          maxPark,
                          color,
                          ariaLabel: `${row.label} in ${season.label}: ${totalAlerts} alerts across ${totalParks} parks.`,
                        })}
                        <div className="mt-0.5 font-mono text-[0.64rem] text-ink-muted tabular">
                          {totalParks > 0
                            ? `${totalAlerts} ${totalAlerts === 1 ? 'alert' : 'alerts'} · ${totalParks} ${totalParks === 1 ? 'park' : 'parks'}`
                            : '—'}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )
            })}
          </div>
        </div>
      ) : (
        activeMonthRow && (() => {
          const color = colorForTopic(activeMonthRow.label)
          const { slices, maxPark } = monthDotsForRow(activeMonthRow)
          const topicTabs = showAll || !coreRows.some((r) => r.label === activeMonthRow.label) ? allActiveRows : coreRows
          return (
            <div>
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-y border-rule py-2">
                <div role="tablist" aria-label="Select topic for monthly maps" className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
                  {topicTabs.map((r) => {
                    const isSel = r.label === activeMonthRow.label
                    return (
                      <button
                        key={r.label}
                        type="button"
                        role="tab"
                        aria-selected={isSel}
                        onClick={() => {
                          setMonthTopicLabel(r.label)
                          setHovered(null)
                        }}
                        className={`inline-flex cursor-pointer items-center gap-1.5 py-0.5 transition-colors ${
                          isSel
                            ? 'font-semibold text-ink underline decoration-2 underline-offset-4'
                            : 'text-ink-muted hover:text-ink'
                        }`}
                      >
                        <span
                          className="h-2 w-2 shrink-0 rounded-full"
                          style={{ background: colorForTopic(r.label) }}
                          aria-hidden="true"
                        />
                        {r.label}
                      </button>
                    )
                  })}
                  {!showAll && hasMore && (
                    <button
                      type="button"
                      onClick={() => setShowAll(true)}
                      className="cursor-pointer font-mono text-[0.7rem] text-ink-muted hover:text-ink"
                    >
                      +{allActiveRows.length - coreRows.length} more
                    </button>
                  )}
                </div>
                <Link
                  href={`/search?q=${encodeURIComponent(activeMonthRow.search)}`}
                  className="shrink-0 font-mono text-[0.7rem] text-ink-muted no-underline hover:text-ink hover:underline"
                >
                  Search
                </Link>
              </div>

              <div className="grid grid-cols-2 gap-x-3.5 gap-y-4 sm:grid-cols-3 lg:grid-cols-4">
                {slices.map(({ ym, label, totalAlerts, totalParks, plotted }) => (
                  <div key={ym} className="min-w-0">
                    <div className="mb-0.5 flex items-baseline justify-between font-mono text-[0.68rem] tabular">
                      <span className="font-sans text-xs font-semibold text-ink">{label}</span>
                      <span className="text-ink-muted">
                        {totalAlerts > 0 ? `${totalAlerts} · ${totalParks} ${totalParks === 1 ? 'park' : 'parks'}` : '—'}
                      </span>
                    </div>
                    {renderMiniMap({
                      topic: activeMonthRow.label,
                      sliceLabel: label,
                      plotted,
                      maxPark,
                      color,
                      ariaLabel: `${activeMonthRow.label} in ${label}: ${totalAlerts} alerts across ${totalParks} parks.`,
                    })}
                  </div>
                ))}
              </div>
            </div>
          )
        })()
      )}

      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 font-mono text-[0.68rem] text-ink-muted">
        <span className="inline-flex items-center gap-1.5">
          <span className="inline-block h-1.5 w-1.5 rounded-full bg-ink-muted/40" aria-hidden="true" />
          All {fmt(allParkCoords.length)} mapped parks underneath · dot area = alerts{partialMonthNote ? ` · ${partialMonthNote}` : ''}
        </span>
        <span>Overlapping dots darken where parks cluster</span>
      </div>
    </div>
  )
}
