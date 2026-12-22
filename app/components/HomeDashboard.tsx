'use client'

import Link from 'next/link'
import { useMemo, useState } from 'react'
import HistoricalParkMap, {
  countFromQuad,
  mapAlerts,
  quadForSlice,
  slicePhrase,
  type HistoricalMapParkItem,
  type MapCategoryFilter,
  type MapWindowKey,
} from '@/app/components/HistoricalParkMap'
import Segmented from '@/app/components/Segmented'
import { CATEGORY_ORDER, type CategoryKey } from '@/lib/categories'
import { placeName } from '@/lib/park-names'
import { alertPath, parkPath } from '@/lib/paths'
import { formatShortDay } from '@/lib/time'

export interface DispatchItem {
  id: string
  href: string
  parks: { code: string; name: string }[]
  title: string
  categoryKey: CategoryKey
  /** Day it was posted (YYYY-MM-DD). */
  day: string
  text: string | null
}

type MapPoint = { code: string; x: number; y: number }

const SHOWN = 6
const fmt = (n: number) => n.toLocaleString('en-US')

const SHORT: Record<CategoryKey, string> = {
  closure: 'Closure',
  danger: 'Danger',
  caution: 'Caution',
  info: 'Info',
  other: 'Other',
}

const PLURAL: Record<MapCategoryFilter, string> = {
  severe: 'Closures and danger',
  all: 'All alerts',
  closure: 'Closures',
  danger: 'Danger',
  caution: 'Caution',
  info: 'Information',
  other: 'Other',
}

/**
 * The map and the newest alerts beside it. One category filter drives both, and
 * picking a park on the map puts that park's alerts in the list.
 */
export default function HomeDashboard({
  mapParks,
  allParkCoords,
  npParkCoords,
  months,
  dispatch,
}: {
  mapParks: HistoricalMapParkItem[]
  allParkCoords: MapPoint[]
  npParkCoords: MapPoint[]
  months: string[]
  dispatch: DispatchItem[]
}) {
  const hasNPs = useMemo(() => mapParks.some((p) => p.isNationalPark), [mapParks])
  const [scope, setScope] = useState<'np' | 'all'>(hasNPs ? 'np' : 'all')
  const [windowKey, setWindowKey] = useState<MapWindowKey>('now')
  const [monthIdx, setMonthIdx] = useState<number | null>(null)
  const [category, setCategory] = useState<MapCategoryFilter>('severe')
  const [selectedCode, setSelectedCode] = useState<string | null>(null)

  const parks = useMemo(
    () => (scope === 'np' ? mapParks.filter((p) => p.isNationalPark) : mapParks),
    [mapParks, scope]
  )

  const counts = useMemo(() => {
    const out: Record<CategoryKey, number> = { closure: 0, danger: 0, caution: 0, info: 0, other: 0 }
    for (const p of parks) {
      const q = quadForSlice(p, windowKey, monthIdx)
      for (const k of CATEGORY_ORDER) out[k] += countFromQuad(q, k)
    }
    return out
  }, [parks, windowKey, monthIdx])

  const included = (key: CategoryKey) =>
    category === 'all' || category === key || (category === 'severe' && (key === 'closure' || key === 'danger'))

  const recent = dispatch.filter((item) => included(item.categoryKey)).slice(0, SHOWN)
  const selected = parks.find((p) => p.code === selectedCode) ?? null
  const phrase = slicePhrase(windowKey, monthIdx === null ? null : months[monthIdx], months)
  const singleCategory = category !== 'severe' && category !== 'all' ? category : null

  const legend = (
    <div role="group" aria-label="Filter the map and the list by category" className="flex flex-wrap items-center gap-x-4 gap-y-1">
      {CATEGORY_ORDER.map((key) => (
        <button
          key={key}
          type="button"
          aria-pressed={included(key)}
          onClick={() => setCategory((prev) => (prev === key ? 'severe' : key))}
          className={`inline-flex cursor-pointer items-center gap-1.5 hover:text-ink ${included(key) ? 'text-ink' : 'text-ink-muted'}`}
        >
          <span
            aria-hidden="true"
            className={`h-2.5 w-2.5 shrink-0 rounded-full ${included(key) ? '' : 'opacity-40'}`}
            style={{ background: `var(--cat-${key})` }}
          />
          {SHORT[key]} <span className="text-ink-muted">{fmt(counts[key])}</span>
        </button>
      ))}
      <button
        type="button"
        onClick={() => setCategory(category === 'all' ? 'severe' : 'all')}
        className="cursor-pointer text-ink-muted underline decoration-rule underline-offset-4 hover:text-ink"
      >
        {category === 'all' ? 'Only closures and danger' : 'Show all'}
      </button>
    </div>
  )

  return (
    <div className="grid gap-x-12 gap-y-10 lg:grid-cols-[1.75fr_1fr] lg:items-start">
      <section aria-labelledby="map-heading">
        <h2 id="map-heading" className="border-b border-rule-strong pb-2 text-lg font-semibold leading-tight">
          {PLURAL[category]} {phrase}
        </h2>
        {mapParks.length > 0 ? (
          <HistoricalParkMap
            parks={parks}
            refCoords={scope === 'np' && npParkCoords.length > 0 ? npParkCoords : allParkCoords}
            months={months}
            category={category}
            windowKey={windowKey}
            onWindowChange={setWindowKey}
            monthIdx={monthIdx}
            onMonthIdxChange={setMonthIdx}
            selectedCode={selected ? selectedCode : null}
            onSelect={setSelectedCode}
            legend={legend}
            controls={
              hasNPs && (
                <Segmented
                  label="Which parks"
                  options={[
                    ['np', 'National Parks'],
                    ['all', 'All units'],
                  ]}
                  value={scope}
                  onChange={setScope}
                />
              )
            }
          />
        ) : (
          <p className="py-10 text-center text-sm text-ink-muted">Park locations didn’t load, so there is no map right now.</p>
        )}
      </section>

      <section aria-labelledby="recent-heading" aria-live="polite">
        {selected ? (
          <ParkAlerts
            park={selected}
            alerts={mapAlerts(selected, windowKey, monthIdx === null ? null : months[monthIdx], category).slice(0, 8)}
            phrase={phrase}
            onClose={() => setSelectedCode(null)}
          />
        ) : (
          <>
            <h2 id="recent-heading" className="border-b border-rule-strong pb-2 text-lg font-semibold leading-tight">
              {category === 'all' ? 'Newest alerts' : `Newest ${PLURAL[category].toLowerCase()}`}
            </h2>
            {recent.length === 0 ? (
              <p className="border-b border-rule py-6 text-sm text-ink-muted">None among the latest alerts.</p>
            ) : (
              <ol className="divide-y divide-rule border-b border-rule">
                {recent.map((item) => (
                  <li key={item.id} className="py-3">
                    <p className="flex items-baseline gap-2 text-xs text-ink-muted">
                      <CategoryDot category={item.categoryKey} />
                      <Link href={parkPath(item.parks[0].code)} className="min-w-0 truncate text-ink-muted no-underline hover:text-ink hover:underline">
                        {placeName(item.parks[0].name)}
                      </Link>
                      {item.parks.length > 1 && <span className="shrink-0">and {item.parks.length - 1} more</span>}
                      <time dateTime={item.day} className="ml-auto shrink-0">
                        {formatShortDay(item.day + 'T17:00:00Z')}
                      </time>
                    </p>
                    <Link href={item.href} className="mt-0.5 block font-medium leading-snug text-ink no-underline hover:underline">
                      {item.title}
                    </Link>
                    {item.text && <p className="mt-1 line-clamp-2 font-serif text-sm leading-snug text-ink-muted">{item.text}</p>}
                  </li>
                ))}
              </ol>
            )}
            <p className="mt-3 text-sm">
              <Link href={singleCategory ? `/changes?category=${singleCategory}` : '/changes'}>All alerts by day</Link>
            </p>
          </>
        )}
      </section>
    </div>
  )
}

function CategoryDot({ category }: { category: CategoryKey }) {
  return (
    <span
      role="img"
      aria-label={SHORT[category]}
      title={SHORT[category]}
      className="h-2 w-2 shrink-0 self-center rounded-full"
      style={{ background: `var(--cat-${category})` }}
    />
  )
}

function ParkAlerts({
  park,
  alerts,
  phrase,
  onClose,
}: {
  park: HistoricalMapParkItem
  alerts: ReturnType<typeof mapAlerts>
  phrase: string
  onClose: () => void
}) {
  return (
    <>
      <div className="flex items-baseline justify-between gap-4 border-b border-rule-strong pb-2">
        <h2 id="recent-heading" className="text-lg font-semibold leading-tight">
          <Link href={parkPath(park.code)} className="no-underline hover:underline">
            {placeName(park.name)}
          </Link>
        </h2>
        <button type="button" onClick={onClose} className="shrink-0 cursor-pointer text-sm text-ink-muted hover:text-ink hover:underline">
          Close
        </button>
      </div>
      {alerts.length === 0 ? (
        <p className="border-b border-rule py-6 text-sm text-ink-muted">Nothing in this category {phrase}.</p>
      ) : (
        <ul className="divide-y divide-rule border-b border-rule">
          {alerts.map((a) => (
            <li key={a.id} className="flex items-baseline gap-2 py-2.5">
              <CategoryDot category={a.category} />
              <Link href={alertPath(park.code, a.id, a.title)} className="min-w-0 flex-1 font-medium leading-snug no-underline hover:underline">
                {a.title}
              </Link>
              <span className="shrink-0 text-xs text-ink-muted">{formatShortDay(a.day + 'T17:00:00Z')}</span>
            </li>
          ))}
        </ul>
      )}
      <p className="mt-3 text-sm">
        <Link href={parkPath(park.code)}>Everything {placeName(park.name)} has posted</Link>
      </p>
    </>
  )
}
