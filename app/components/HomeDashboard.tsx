'use client'

import Link from 'next/link'
import { useMemo, useState } from 'react'
import CategoryBadge from '@/app/components/CategoryBadge'
import DiffText from '@/app/components/DiffText'
import ParkMap, { type MapParkItem } from '@/app/components/ParkMap'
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

/**
 * Interactive Homepage workspace:
 * - Clicking any top KPI tile cross-filters both the US Park Alert Map and the Live Dispatch feed.
 * - Side-by-side layout on desktop (Map left, Live Dispatch right); clean stacked flow on mobile.
 */
export default function HomeDashboard({
  activeByCategory,
  mapParks,
  dispatch,
  dispatchHeading,
  parksForDatalist,
}: {
  activeByCategory: Record<CategoryKey, number>
  mapParks: MapParkItem[]
  dispatch: DispatchItem[]
  dispatchHeading: string
  parksForDatalist: { code: string; name: string }[]
}) {
  const [selectedCategory, setSelectedCategory] = useState<CategoryKey | 'all'>('all')
  const [kindFilter, setKindFilter] = useState<'all' | 'posted' | 'edited'>('all')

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
      {/* Interactive Category Filter KPI Strip */}
      <ul
        aria-label="Posted now by category — select to filter map and live dispatch"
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
                  <span className="font-display text-3xl font-bold leading-none tracking-tight tabular sm:text-4xl">
                    {fmt(activeByCategory[key])}
                  </span>
                  {isActive && (
                    <span className="text-[0.65rem] font-semibold uppercase tracking-wide text-ink-muted">
                      Active
                    </span>
                  )}
                </div>
                <span className="mt-1 flex items-center gap-1.5 text-sm text-ink-muted group-hover:text-ink">
                  <span aria-hidden="true" className="h-2.5 w-2.5 shrink-0" style={{ background: `var(--cat-${key})` }} />
                  <span className="truncate font-medium">{SHORT[key]}</span>
                </span>
              </button>
            </li>
          )
        })}
      </ul>

      <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-xs text-ink-muted">
        <span>
          {selectedCategory === 'all' ? (
            'Posted now by NPS category. Click any tile to filter the map and dispatch.'
          ) : (
            <>
              Filtering by <strong className="text-ink">{SHORT[selectedCategory]}</strong>.{' '}
              <button
                type="button"
                onClick={() => setSelectedCategory('all')}
                className="cursor-pointer underline hover:text-ink"
              >
                Show all categories
              </button>
            </>
          )}
        </span>
        <Link href="/numbers" className="no-underline hover:underline">
          All trends &amp; hazards →
        </Link>
      </div>

      {/* Quick Park Jump Bar */}
      <form action="/parks" role="search" className="mt-5">
        <label htmlFor="park-q" className="sr-only">
          Find a park
        </label>
        <div className="flex gap-2">
          <input
            id="park-q"
            name="q"
            type="search"
            list="home-park-names"
            autoComplete="off"
            placeholder="Find a park (e.g. Yosemite)"
            className="field-control min-h-11 border-rule-strong text-base"
          />
          <datalist id="home-park-names">
            {parksForDatalist.map((p) => (
              <option key={p.code} value={p.name} />
            ))}
          </datalist>
          <button type="submit" className="btn-primary min-h-11 px-5 text-base">
            Go
          </button>
        </div>
      </form>

      {/* Flagship 2-Column Workspace: Live Map + Live Dispatch */}
      <div className="mt-6 grid gap-6 lg:grid-cols-[1.42fr_1fr] lg:items-start">
        <section aria-labelledby="map-heading" className="border border-rule bg-surface p-4">
          <div className="mb-2 flex items-baseline justify-between gap-2">
            <h2 id="map-heading" className="text-lg font-bold">
              Active alerts map
            </h2>
            <Link href="/numbers#map" className="text-xs text-ink-muted no-underline hover:text-ink hover:underline">
              Full view →
            </Link>
          </div>
          {mapParks.length > 0 ? (
            <ParkMap
              parks={mapParks}
              category={selectedCategory}
              onCategoryChange={setSelectedCategory}
              showFilterBar={false}
              compact
            />
          ) : (
            <p className="py-10 text-center text-sm text-ink-muted">Map coordinates are temporarily unavailable.</p>
          )}
        </section>

        <section aria-labelledby="dispatch-heading" className="border border-rule bg-surface">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-rule bg-paper-raised/45 px-4 py-3">
            <div>
              <h2 id="dispatch-heading" className="text-lg font-bold leading-tight">
                {dispatchHeading}
              </h2>
              <p className="text-xs text-ink-muted tabular">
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
                    <time dateTime={item.seenAt} className="tabular">
                      {item.timeLabel}
                    </time>
                  </div>
                  <Link href={item.href} className="mt-1 block font-display text-base font-bold leading-snug no-underline hover:underline">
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

          <div className="flex items-center justify-between border-t border-rule bg-paper/45 px-4 py-2.5 text-xs">
            <Link href={changesHref} className="font-semibold no-underline hover:underline">
              View all changes →
            </Link>
            <a href="/feeds/changes.xml" className="text-ink-muted no-underline hover:text-ink hover:underline">
              RSS
            </a>
          </div>
        </section>
      </div>
    </div>
  )
}
