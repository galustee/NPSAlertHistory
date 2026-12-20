'use client'

import Link from 'next/link'
import { useMemo, useState } from 'react'
import ParkCombobox from '@/app/components/ParkCombobox'
import HistoricalParkMap, {
  countFromQuad,
  quadForSlice,
  type HistoricalMapParkItem,
  type MapWindowKey,
} from '@/app/components/HistoricalParkMap'
import { CATEGORY_ORDER, type CategoryKey } from '@/lib/categories'
import { parkPath } from '@/lib/paths'
import type { DiffSegment } from '@/lib/word-diff'

export interface DispatchItem {
  id: string
  href: string
  parks: { code: string; name: string }[]
  title: string
  category: string | null
  categoryKey: CategoryKey
  kind: 'posted' | 'edited'
  seenAt: string
  timeLabel: string
  statsLabel: string | null
  excerptText: string | null
  diffSegments: DiffSegment[] | null
}

const fmt = (n: number) => n.toLocaleString('en-US')
const SHORT: Record<CategoryKey, string> = {
  closure: 'Closure',
  danger: 'Danger',
  caution: 'Caution',
  info: 'Info',
  other: 'Other',
}

function shortParkName(name: string): string {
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
    .trim()
}

/**
 * Frameless homepage workspace:
 * - Slim park jump bar directly on paper.
 * - Left: frameless US map (defaulting to `Now`), merged category filter/legend,
 *   12-month scrubber, and concise territories line.
 * - Right: hairline-ruled `Last 24 hours` / `Latest changes` ledger with crisp
 *   single-line metadata and no mid-word clipped diffs.
 */
export default function HomeDashboard({
  activeByCategory,
  mapParks,
  allParkCoords = [],
  months,
  dispatch,
  dispatchHeading,
  parksForDatalist,
}: {
  activeByCategory: Record<CategoryKey, number>
  mapParks: HistoricalMapParkItem[]
  allParkCoords?: { code: string; x: number; y: number }[]
  months: string[]
  dispatch: DispatchItem[]
  dispatchHeading: string
  parksForDatalist: { code: string; name: string }[]
}) {
  const [windowKey, setWindowKey] = useState<MapWindowKey>('now')
  const [monthIdx, setMonthIdx] = useState<number | null>(null)
  const [selectedCategory, setSelectedCategory] = useState<CategoryKey | 'all'>('all')
  const [kindFilter, setKindFilter] = useState<'all' | 'posted' | 'edited'>('all')

  const categoryCounts = useMemo(() => {
    if (mapParks.length === 0 || (monthIdx === null && windowKey === 'now')) {
      return activeByCategory
    }
    const counts: Record<CategoryKey, number> = { closure: 0, danger: 0, caution: 0, info: 0, other: 0 }
    for (const p of mapParks) {
      const q = quadForSlice(p, windowKey, monthIdx)
      counts.closure += countFromQuad(q, 'closure')
      counts.danger += countFromQuad(q, 'danger')
      counts.caution += countFromQuad(q, 'caution')
      counts.info += countFromQuad(q, 'info')
    }
    return counts
  }, [mapParks, windowKey, monthIdx, activeByCategory])

  const filteredDispatch = useMemo(() => {
    return dispatch.filter((item) => {
      if (selectedCategory !== 'all' && item.categoryKey !== selectedCategory) return false
      if (kindFilter !== 'all' && item.kind !== kindFilter) return false
      return true
    })
  }, [dispatch, selectedCategory, kindFilter])

  const shownDispatch = filteredDispatch.slice(0, 8)
  const changesHref =
    selectedCategory !== 'all'
      ? `/changes?category=${selectedCategory}${kindFilter !== 'all' ? `&kind=${kindFilter}` : ''}`
      : kindFilter !== 'all'
        ? `/changes?kind=${kindFilter}`
        : '/changes'

  return (
    <div>
      {/* Direct park jump bar floating cleanly on paper */}
      <form action="/parks" role="search" className="mb-6">
        <label htmlFor="park-q" className="sr-only">
          Find a park
        </label>
        <div className="flex gap-2">
          <ParkCombobox
            id="park-q"
            name="q"
            parks={parksForDatalist}
            placeholder="Find a park (e.g. Yosemite)"
            inputClassName="field-control min-h-10 border-rule-strong bg-surface text-sm sm:text-base"
            navigateOnSelect
          />
          <button type="submit" className="btn-primary min-h-10 px-5">
            Go
          </button>
        </div>
      </form>

      {/* Frameless 2-column front page: US map + hairline-ruled recent ledger */}
      <div className="grid gap-8 lg:grid-cols-[1.52fr_1fr] lg:items-start lg:gap-9">
        <section aria-label="United States park alert map">
          {/* Merged category filter row (also serves as the map's color legend) */}
          <div
            role="group"
            aria-label="Filter map and recent changes by category"
            className="mb-3 flex flex-wrap items-center gap-x-4 gap-y-1.5 border-b border-rule pb-2.5 font-mono text-xs tabular"
          >
            {CATEGORY_ORDER.map((key) => {
              const isActive = selectedCategory === key
              const isDimmed = selectedCategory !== 'all' && !isActive
              return (
                <button
                  key={key}
                  type="button"
                  aria-pressed={isActive}
                  onClick={() => setSelectedCategory((prev) => (prev === key ? 'all' : key))}
                  className={`inline-flex cursor-pointer items-center gap-1.5 transition-opacity hover:text-ink ${
                    isActive
                      ? 'font-semibold text-ink underline decoration-2 underline-offset-4'
                      : isDimmed
                        ? 'text-ink-muted opacity-45 hover:opacity-100'
                        : 'text-ink'
                  }`}
                >
                  <span
                    aria-hidden="true"
                    className="h-2.5 w-2.5 shrink-0 rounded-full"
                    style={{ background: `var(--cat-${key})` }}
                  />
                  <span>{SHORT[key]}</span>
                  <span className="text-ink-muted">{fmt(categoryCounts[key])}</span>
                </button>
              )
            })}
            {selectedCategory !== 'all' && (
              <button
                type="button"
                onClick={() => setSelectedCategory('all')}
                className="ml-auto cursor-pointer text-[0.72rem] text-ink-muted underline decoration-rule underline-offset-2 hover:text-ink"
              >
                Clear
              </button>
            )}
          </div>

          {mapParks.length > 0 ? (
            <HistoricalParkMap
              parks={mapParks}
              allParkCoords={allParkCoords}
              months={months}
              category={selectedCategory}
              windowKey={windowKey}
              onWindowChange={setWindowKey}
              monthIdx={monthIdx}
              onMonthIdxChange={setMonthIdx}
            />
          ) : (
            <p className="py-10 text-center text-sm text-ink-muted">Map coordinates unavailable.</p>
          )}
        </section>

        <section aria-labelledby="dispatch-heading">
          <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-rule-strong pb-2">
            <div className="flex items-baseline gap-2.5">
              <h2 id="dispatch-heading" className="text-base font-semibold leading-tight">
                {dispatchHeading}
              </h2>
              <span className="font-mono text-[0.7rem] text-ink-muted tabular">
                {shownDispatch.length < filteredDispatch.length
                  ? `${shownDispatch.length} of ${filteredDispatch.length}`
                  : `${filteredDispatch.length}`}
              </span>
            </div>
            <div role="group" aria-label="Filter recent changes" className="inline-flex text-xs">
              {([
                ['all', 'All'],
                ['posted', 'New'],
                ['edited', 'Edits'],
              ] as const).map(([val, label], idx) => (
                <button
                  key={val}
                  type="button"
                  aria-pressed={kindFilter === val}
                  onClick={() => setKindFilter(val)}
                  className={`cursor-pointer px-2 py-0.5 transition-colors ${idx > 0 ? 'ml-0.5' : ''} ${
                    kindFilter === val
                      ? 'font-semibold text-ink underline decoration-band-accent decoration-2 underline-offset-4'
                      : 'text-ink-muted hover:text-ink'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          {shownDispatch.length === 0 ? (
            <p className="py-8 text-sm text-ink-muted">
              No recent changes match this filter.
            </p>
          ) : (
            <ol className="divide-y divide-rule border-b border-rule">
              {shownDispatch.map((item) => (
                <li key={item.id} className="py-2.5 transition-colors">
                  <div className="flex items-center gap-x-1.5 text-[0.72rem] text-ink-muted">
                    <span
                      aria-hidden="true"
                      className="h-2 w-2 shrink-0 rounded-full"
                      style={{ background: `var(--cat-${item.categoryKey})` }}
                      title={SHORT[item.categoryKey]}
                    />
                    <Link
                      href={parkPath(item.parks[0].code)}
                      title={item.parks[0].name}
                      className="min-w-0 truncate font-medium text-ink-muted no-underline hover:text-ink hover:underline"
                    >
                      {shortParkName(item.parks[0].name)}
                    </Link>
                    {item.parks.length > 1 && (
                      <span className="shrink-0 font-mono text-[0.68rem]">+{item.parks.length - 1}</span>
                    )}
                    <span aria-hidden="true" className="shrink-0">·</span>
                    <span className="shrink-0 font-mono text-[0.68rem] tabular">
                      {item.kind === 'posted' ? 'new' : item.statsLabel ?? 'edited'}
                    </span>
                    <span aria-hidden="true" className="shrink-0">·</span>
                    <time dateTime={item.seenAt} className="shrink-0 font-mono text-[0.68rem] tabular">
                      {item.timeLabel}
                    </time>
                  </div>
                  <Link
                    href={item.href}
                    className="mt-0.5 block text-[0.9rem] font-medium leading-snug text-ink no-underline hover:underline"
                  >
                    {item.title}
                  </Link>
                  {item.excerptText && (
                    <p className="mt-0.5 line-clamp-1 font-serif text-[0.8rem] leading-snug text-ink-muted">
                      {item.excerptText}
                    </p>
                  )}
                </li>
              ))}
            </ol>
          )}

          <div className="mt-3 flex items-center justify-between text-xs">
            <Link href={changesHref} className="font-medium no-underline hover:underline">
              All changes →
            </Link>
            <Link href="/trends" className="text-ink-muted no-underline hover:text-ink hover:underline">
              Trends →
            </Link>
          </div>
        </section>
      </div>
    </div>
  )
}
