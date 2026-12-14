'use client'

import Link from 'next/link'
import { useMemo, useState } from 'react'
import CategoryBadge from '@/app/components/CategoryBadge'
import DiffText from '@/app/components/DiffText'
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
  info: 'Information',
  other: 'Other',
}

function monthShort(ym: string): string {
  return new Date(ym + '-15T12:00:00Z').toLocaleDateString('en-US', { month: 'short', timeZone: 'UTC' })
}

const WINDOW_TAG: Record<MapWindowKey, string> = {
  now: 'Active now',
  d30: 'Last 30 days',
  m6: 'Last 6 months',
  yr1: '1-year archive',
}

/**
 * Interactive Homepage workspace:
 * - Time window (Now / 30d / 6m / 1 yr) and 12-month scrubber drive both
 *   the 4 category KPI tiles and the US Alert Map.
 * - Clicking any KPI tile cross-filters both the Map and the Latest Changes feed.
 */
export default function HomeDashboard({
  activeByCategory,
  mapParks,
  months,
  dispatch,
  dispatchHeading,
  parksForDatalist,
}: {
  activeByCategory: Record<CategoryKey, number>
  mapParks: HistoricalMapParkItem[]
  months: string[]
  dispatch: DispatchItem[]
  dispatchHeading: string
  parksForDatalist: { code: string; name: string }[]
}) {
  const [windowKey, setWindowKey] = useState<MapWindowKey>('yr1')
  const [monthIdx, setMonthIdx] = useState<number | null>(null)
  const [selectedCategory, setSelectedCategory] = useState<CategoryKey | 'all'>('all')
  const [kindFilter, setKindFilter] = useState<'all' | 'posted' | 'edited'>('all')

  const kpiCounts = useMemo(() => {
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

  const sliceLabel =
    monthIdx !== null && months[monthIdx] ? `${monthShort(months[monthIdx])} ${months[monthIdx].slice(0, 4)}` : WINDOW_TAG[windowKey]

  return (
    <div>
      {/* Interactive Category Filter KPI Strip (synced to selected map window) */}
      <ul
        aria-label={`Alerts by category (${sliceLabel}) — select to filter map and live dispatch`}
        className="grid grid-cols-2 border-l border-t border-rule bg-surface sm:grid-cols-4"
      >
        {CATEGORY_ORDER.map((key) => {
          const isActive = selectedCategory === key
          const isDimmed = selectedCategory !== 'all' && !isActive
          return (
            <li key={key} className="border-b border-r border-rule">
              <button
                type="button"
                aria-pressed={isActive}
                onClick={() => setSelectedCategory((prev) => (prev === key ? 'all' : key))}
                className={`group relative flex w-full cursor-pointer flex-col justify-between gap-1 px-4 pb-3.5 pt-4 text-left transition-colors ${
                  isActive ? 'bg-paper-raised/80' : 'hover:bg-paper-raised/45'
                } ${isDimmed ? 'opacity-65 hover:opacity-100' : ''}`}
              >
                <span
                  aria-hidden="true"
                  className={`absolute inset-x-0 top-0 transition-all ${isActive ? 'h-1.5' : 'h-1'}`}
                  style={{ background: `var(--cat-${key})` }}
                />
                <div className="flex items-baseline justify-between gap-2">
                  <span className="font-mono text-2xl font-semibold leading-none tracking-tight tabular sm:text-3xl">
                    {fmt(kpiCounts[key])}
                  </span>
                  {isActive && (
                    <span className="font-mono text-[0.65rem] font-medium uppercase tracking-wide text-ink-muted">
                      Active
                    </span>
                  )}
                </div>
                <span className="mt-1 flex items-center gap-1.5 text-xs text-ink-muted group-hover:text-ink sm:text-sm">
                  <span aria-hidden="true" className="h-2 w-2 shrink-0" style={{ background: `var(--cat-${key})` }} />
                  <span className="truncate font-medium">{SHORT[key]}</span>
                </span>
              </button>
            </li>
          )
        })}
      </ul>

      {selectedCategory !== 'all' && (
        <div className="mt-2 flex items-center gap-2 text-xs text-ink-muted">
          <span>
            Filter: <strong className="font-medium text-ink">{SHORT[selectedCategory]}</strong>
          </span>
          <button
            type="button"
            onClick={() => setSelectedCategory('all')}
            className="cursor-pointer underline hover:text-ink"
          >
            Clear
          </button>
        </div>
      )}

      {/* Quick Park Jump Bar */}
      <form action="/parks" role="search" className="mt-4">
        <label htmlFor="park-q" className="sr-only">
          Find a park
        </label>
        <div className="flex gap-2">
          <ParkCombobox
            id="park-q"
            name="q"
            parks={parksForDatalist}
            placeholder="Find a park (e.g. Yosemite)"
            inputClassName="field-control min-h-10 border-rule-strong text-sm sm:text-base"
            navigateOnSelect
          />
          <button type="submit" className="btn-primary min-h-10 px-5">
            Go
          </button>
        </div>
      </form>

      {/* Flagship 2-Column Workspace: Historical US Map + Live Dispatch */}
      <div className="mt-5 grid gap-5 lg:grid-cols-[1.42fr_1fr] lg:items-start">
        <section aria-labelledby="map-heading" className="border border-rule bg-surface p-4">
          <div className="mb-2.5 flex items-baseline justify-between gap-2">
            <h2 id="map-heading" className="text-base font-semibold">
              Alert footprint
            </h2>
            <span className="font-mono text-xs text-ink-muted">{sliceLabel}</span>
          </div>
          {mapParks.length > 0 ? (
            <HistoricalParkMap
              parks={mapParks}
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

        <section aria-labelledby="dispatch-heading" className="border border-rule bg-surface">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-rule bg-paper-raised/45 px-4 py-3">
            <div>
              <h2 id="dispatch-heading" className="text-base font-semibold leading-tight">
                {dispatchHeading}
              </h2>
              <p className="font-mono text-xs text-ink-muted tabular">
                {filteredDispatch.length} {filteredDispatch.length === 1 ? 'change' : 'changes'}
                {selectedCategory !== 'all' ? ` · ${SHORT[selectedCategory]}` : ''}
              </p>
            </div>
            <div role="group" aria-label="Filter dispatch by change type" className="inline-flex border border-rule bg-surface text-xs">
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
                  className={`cursor-pointer px-2.5 py-1 font-medium transition-colors ${idx > 0 ? 'border-l border-rule' : ''} ${
                    kindFilter === val ? 'bg-band text-band-ink' : 'text-ink-muted hover:text-ink'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          {shownDispatch.length === 0 ? (
            <p className="px-4 py-10 text-center text-sm text-ink-muted">
              No recent changes match this filter.
            </p>
          ) : (
            <ol className="divide-y divide-rule">
              {shownDispatch.map((item) => (
                <li key={item.id} className="px-4 py-3 transition-colors hover:bg-paper-raised/40">
                  <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs text-ink-muted">
                    <CategoryBadge category={item.category} />
                    <span className="font-medium text-ink">
                      {item.parks.length === 1 ? (
                        <Link href={parkPath(item.parks[0].code)} className="no-underline hover:underline">
                          {item.parks[0].name}
                        </Link>
                      ) : (
                        <>
                          <Link href={parkPath(item.parks[0].code)} className="no-underline hover:underline">
                            {item.parks[0].name}
                          </Link>{' '}
                          <span className="font-normal text-ink-muted">+{item.parks.length - 1}</span>
                        </>
                      )}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>{item.kind === 'posted' ? 'New' : item.statsLabel ?? 'Edited'}</span>
                    <span aria-hidden="true">·</span>
                    <time dateTime={item.seenAt} className="font-mono text-[0.72rem] tabular">
                      {item.timeLabel}
                    </time>
                  </div>
                  <Link href={item.href} className="mt-1 block text-[0.95rem] font-semibold leading-snug no-underline hover:underline">
                    {item.title}
                  </Link>
                  {item.diffSegments ? (
                    <p className="mt-1 line-clamp-2 font-serif text-sm leading-relaxed text-ink">
                      <DiffText segments={item.diffSegments} />
                    </p>
                  ) : item.excerptText ? (
                    <p className="mt-1 line-clamp-2 font-serif text-sm leading-relaxed text-ink-muted">{item.excerptText}</p>
                  ) : null}
                </li>
              ))}
            </ol>
          )}

          <div className="border-t border-rule bg-paper/45 px-4 py-2.5 text-xs">
            <Link href={changesHref} className="font-medium no-underline hover:underline">
              All changes →
            </Link>
          </div>
        </section>
      </div>
    </div>
  )
}
