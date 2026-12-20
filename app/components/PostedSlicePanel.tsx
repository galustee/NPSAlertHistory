'use client'

import Link from 'next/link'
import { useMemo, useState } from 'react'
import type { FilteredPostedPark, MainCategory, PostedExplorerResult } from '@/lib/data-science'
import { alertPath, parkPath } from '@/lib/paths'
import { formatDayKey } from '@/lib/time'

const W = 975
const H = 610
const MAX_R = 16
const fmt = (n: number) => n.toLocaleString('en-US')

const CAT_LABELS: Record<MainCategory, string> = {
  closure: 'Closure',
  danger: 'Danger',
  caution: 'Caution',
  info: 'Info',
}

const SEVERITY_RANK: Record<MainCategory, number> = {
  closure: 0,
  danger: 1,
  caution: 2,
  info: 3,
}

type SortMode = 'edited' | 'newest' | 'severe'

function shortDay(day: string): string {
  return formatDayKey(day).replace(/^\w+, /, '')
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
    .trim()
}

/**
 * Frameless linked slice view rendered under `Alerts posted` whenever a date
 * range, category, or park is active (or toggled open). Traces aggregate bars
 * straight back to an Albers USA park map and the underlying NPS alerts.
 */
export default function PostedSlicePanel({
  result,
  allParkCoords,
  rangeLabel,
  activeCat,
  pinnedPark,
  pinnedParkName,
  onSelectPark,
  onClear,
  onCopyLink,
  copied,
}: {
  result: PostedExplorerResult
  allParkCoords: { code: string; x: number; y: number }[]
  rangeLabel: string | null
  activeCat: MainCategory | null
  pinnedPark: string | null
  pinnedParkName: string | null
  onSelectPark: (code: string | null) => void
  onClear: () => void
  onCopyLink: () => void
  copied: boolean
}) {
  const [sortMode, setSortMode] = useState<SortMode>('edited')
  const [limit, setLimit] = useState(10)
  const [hoverCode, setHoverCode] = useState<string | null>(null)

  const plotted = useMemo(
    () => result.parks.filter((p): p is FilteredPostedPark & { x: number; y: number } => p.x !== null && p.y !== null),
    [result.parks]
  )
  const maxPark = Math.max(1, ...plotted.map((p) => p.count))
  const radius = (v: number) => (v <= 0 ? 0 : Math.max(2.6, Math.sqrt(v / maxPark) * MAX_R))

  const mapLabels = useMemo(() => {
    const boxes: { x0: number; x1: number; y0: number; y1: number }[] = []
    const out: { code: string; text: string; x: number; y: number; anchor: 'start' | 'end' }[] = []
    const ordered = pinnedPark
      ? [
          ...plotted.filter((p) => p.code === pinnedPark),
          ...plotted.filter((p) => p.code !== pinnedPark),
        ]
      : plotted
    for (const p of ordered) {
      if (out.length >= 3) break
      const text = shortParkLabel(p.name)
      const r = radius(p.count)
      const w = text.length * 10.2 + 12
      const candidates: { x: number; y: number; anchor: 'start' | 'end' }[] = [
        { x: p.x + r + 6, y: p.y + 5, anchor: 'start' },
        { x: p.x - r - 6, y: p.y + 5, anchor: 'end' },
      ]
      for (const c of candidates) {
        const x0 = c.anchor === 'start' ? c.x : c.x - w
        const x1 = x0 + w
        if (x0 < 8 || x1 > W - 8) continue
        const y0 = c.y - 14
        const y1 = c.y + 5
        if (boxes.some((b) => !(x1 < b.x0 || x0 > b.x1 || y1 < b.y0 || y0 > b.y1))) continue
        boxes.push({ x0, x1, y0, y1 })
        out.push({ code: p.code, text, ...c })
        break
      }
    }
    return out
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [plotted, maxPark, pinnedPark])

  const hovered = useMemo(() => plotted.find((p) => p.code === hoverCode) ?? null, [plotted, hoverCode])

  const sortedAlerts = useMemo(() => {
    const copy = [...result.items]
    if (sortMode === 'edited') {
      copy.sort((a, b) => b.versions - a.versions || b.day.localeCompare(a.day) || a.title.localeCompare(b.title))
    } else if (sortMode === 'newest') {
      copy.sort((a, b) => b.day.localeCompare(a.day) || b.versions - a.versions || a.title.localeCompare(b.title))
    } else {
      copy.sort(
        (a, b) =>
          SEVERITY_RANK[a.cat] - SEVERITY_RANK[b.cat] ||
          b.versions - a.versions ||
          b.day.localeCompare(a.day)
      )
    }
    return copy
  }, [result.items, sortMode])

  const shownAlerts = sortedAlerts.slice(0, limit)
  const remaining = Math.max(0, sortedAlerts.length - shownAlerts.length)

  const tooltipLeftPct = hovered ? (hovered.x / W) * 100 : 0
  const tooltipTopPct = hovered ? (hovered.y / H) * 100 : 0

  const sliceParts = [
    rangeLabel,
    activeCat ? CAT_LABELS[activeCat] : null,
    pinnedParkName ?? (pinnedPark ? pinnedPark.toUpperCase() : null),
  ].filter(Boolean)

  return (
    <div className="mt-4 border-t border-rule pt-4">
      <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
        <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-1">
          <p className="font-mono text-xs tabular text-ink">
            <strong>{fmt(result.total)}</strong> {result.total === 1 ? 'alert' : 'alerts'} across{' '}
            <strong>{fmt(result.parkCount)}</strong> {result.parkCount === 1 ? 'park' : 'parks'}
            {sliceParts.length > 0 && (
              <span className="text-ink-muted"> · {sliceParts.join(' · ')}</span>
            )}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 text-xs">
          <button
            type="button"
            onClick={onCopyLink}
            className="cursor-pointer font-mono text-[0.72rem] text-ink-muted underline decoration-rule underline-offset-2 hover:text-ink"
          >
            {copied ? 'Link copied' : 'Copy link'}
          </button>
          {(rangeLabel || activeCat || pinnedPark) && (
            <button
              type="button"
              onClick={onClear}
              className="cursor-pointer font-mono text-[0.72rem] text-ink-muted underline decoration-rule underline-offset-2 hover:text-ink"
            >
              Clear
            </button>
          )}
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-[1.08fr_1fr] lg:items-start">
        <div>
          <div className="relative w-full" style={{ aspectRatio: `${W} / ${H}` }}>
            <svg
              viewBox={`0 0 ${W} ${H}`}
              className="block h-full w-full"
              role="img"
              aria-label={`US map of ${plotted.length} parks matching the selected slice.`}
              onMouseLeave={() => setHoverCode(null)}
            >
              <image href="/maps/us-albers.svg" x={0} y={0} width={W} height={H} />
              {allParkCoords.map((pt) => (
                <circle
                  key={`ref-${pt.code}`}
                  cx={pt.x}
                  cy={pt.y}
                  r={1.55}
                  fill="var(--ink-muted)"
                  fillOpacity={0.26}
                  pointerEvents="none"
                />
              ))}
              {plotted.map((p) => {
                const r = radius(p.count)
                const isPinned = pinnedPark === p.code
                const isHov = hoverCode === p.code
                return (
                  <g key={p.code}>
                    {isPinned && (
                      <circle
                        cx={p.x}
                        cy={p.y}
                        r={r + 4.5}
                        fill="none"
                        stroke="var(--band-accent)"
                        strokeWidth={2.6}
                        pointerEvents="none"
                      />
                    )}
                    <circle
                      cx={p.x}
                      cy={p.y}
                      r={r}
                      fill={isPinned ? 'var(--band-accent)' : activeCat ? `var(--cat-${activeCat})` : 'var(--chart)'}
                      fillOpacity={isHov || isPinned ? 0.96 : 0.78}
                      stroke="var(--paper)"
                      strokeWidth={isHov ? 2.2 : 1.1}
                      className="cursor-pointer transition-opacity"
                      onMouseEnter={() => setHoverCode(p.code)}
                      onClick={() => onSelectPark(isPinned ? null : p.code)}
                    >
                      <title>
                        {p.name}: {p.count} {p.count === 1 ? 'alert' : 'alerts'}
                      </title>
                    </circle>
                  </g>
                )
              })}
              {mapLabels.map((l) => (
                <text
                  key={`lbl-${l.code}`}
                  x={l.x}
                  y={l.y}
                  textAnchor={l.anchor}
                  fontSize={16}
                  fontWeight={600}
                  fill="var(--ink)"
                  style={{ paintOrder: 'stroke', stroke: 'var(--paper-raised)', strokeWidth: 4, strokeLinejoin: 'round' }}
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
          {plotted.length > 0 && (
            <div className="mt-1.5 flex items-center justify-between font-mono text-[0.68rem] text-ink-muted">
              <span>
                {fmt(plotted.length)} mapped {plotted.length === 1 ? 'park' : 'parks'}
              </span>
              {pinnedPark ? (
                <Link href={parkPath(pinnedPark)} className="no-underline hover:underline">
                  Open {pinnedParkName ?? pinnedPark.toUpperCase()} →
                </Link>
              ) : (
                <span>Top: {shortParkLabel(plotted[0].name)} ({plotted[0].count})</span>
              )}
            </div>
          )}
        </div>

        <div>
          <div className="mb-2 flex items-center justify-between gap-2">
            <span className="font-mono text-[0.7rem] text-ink-muted">Matching alerts</span>
            <div role="group" aria-label="Sort matching alerts" className="inline-flex border border-rule bg-paper text-[0.7rem]">
              {(
                [
                  ['edited', 'Most edited'],
                  ['newest', 'Newest'],
                  ['severe', 'Severe'],
                ] as const
              ).map(([m, label], idx) => (
                <button
                  key={m}
                  type="button"
                  aria-pressed={sortMode === m}
                  onClick={() => {
                    setSortMode(m)
                    setLimit(10)
                  }}
                  className={`cursor-pointer px-2 py-0.5 font-medium transition-colors ${idx > 0 ? 'border-l border-rule' : ''} ${
                    sortMode === m ? 'bg-band text-band-ink' : 'text-ink-muted hover:text-ink'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          {shownAlerts.length === 0 ? (
            <p className="border-t border-rule py-5 text-xs text-ink-muted">No alerts in this slice.</p>
          ) : (
            <ul className="divide-y divide-rule border-y border-rule">
              {shownAlerts.map((a) => (
                <li key={`${a.parkCode}-${a.id}`} className="py-2 text-xs">
                  <div className="flex items-start gap-2">
                    <span
                      className="mt-1.5 h-2 w-2 shrink-0"
                      style={{ background: `var(--cat-${a.cat})` }}
                      title={CAT_LABELS[a.cat]}
                      aria-hidden="true"
                    />
                    <div className="min-w-0 flex-1">
                      <Link
                        href={alertPath(a.parkCode, a.id, a.title)}
                        className="block truncate font-medium text-ink no-underline hover:underline"
                        title={a.title}
                      >
                        {a.title}
                      </Link>
                      <p className="mt-0.5 flex flex-wrap items-center gap-x-1.5 font-mono text-[0.68rem] text-ink-muted tabular">
                        <button
                          type="button"
                          onClick={() => onSelectPark(pinnedPark === a.parkCode ? null : a.parkCode)}
                          className="cursor-pointer font-sans text-ink-muted hover:text-ink hover:underline"
                        >
                          {a.parkName}
                        </button>
                        <span aria-hidden="true">·</span>
                        <span>{shortDay(a.day)}</span>
                        {a.versions > 1 && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span>{a.versions}v</span>
                          </>
                        )}
                      </p>
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          )}

          {remaining > 0 && (
            <button
              type="button"
              onClick={() => setLimit((prev) => prev + 15)}
              className="mt-2 cursor-pointer font-mono text-[0.72rem] text-ink-muted underline decoration-rule underline-offset-2 hover:text-ink"
            >
              Show {Math.min(15, remaining)} more ({fmt(remaining)} left)
            </button>
          )}
        </div>
      </div>
    </div>
  )
}
