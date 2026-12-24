'use client'

import Link from '@/app/components/Link'
import { useRouter } from 'next/navigation'
import { useMemo, useState } from 'react'
import ParkCombobox from '@/app/components/ParkCombobox'
import HistoricalParkMap, {
  countFromQuad,
  quadForSlice,
  type HistoricalMapParkItem,
  type MapCategoryFilter,
  type MapWindowKey,
} from '@/app/components/HistoricalParkMap'
import HomeTimelinePreview, { type HomeTimelinePark } from '@/app/components/HomeTimelinePreview'
import { CATEGORY_ORDER, type CategoryKey } from '@/lib/categories'
import { parkPath } from '@/lib/paths'
import { RECORD_START_DAY } from '@/lib/timeline'

export interface DispatchItem {
  id: string
  href: string
  parks: { code: string; name: string }[]
  title: string
  category: string | null
  categoryKey: CategoryKey
  seenAt: string
  timeLabel: string
  excerptText: string | null
}

export interface HomeTopicItem {
  label: string
  search: string
  alerts: number
  parks: number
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

function isoDay(d: Date): string {
  return d.toISOString().slice(0, 10)
}

function lastMondayOfMay(year: number): string {
  const d = new Date(Date.UTC(year, 4, 31))
  d.setUTCDate(31 - ((d.getUTCDay() + 6) % 7))
  return isoDay(d)
}

function firstMondayOfSep(year: number): string {
  const d = new Date(Date.UTC(year, 8, 1))
  d.setUTCDate(1 + ((8 - d.getUTCDay()) % 7))
  return isoDay(d)
}

function buildDatePresets(today: string): { label: string; day: string }[] {
  const nowMs = Date.parse(today + 'T12:00:00Z')
  const year = Number(today.slice(0, 4))
  const ago30 = isoDay(new Date(nowMs - 30 * 86_400_000))
  const mostRecent = (fn: (y: number) => string) => {
    const thisYear = fn(year)
    return thisYear <= today ? thisYear : fn(year - 1)
  }
  const raw = [
    { label: '30 days ago', day: ago30 },
    { label: 'Memorial Day', day: mostRecent(lastMondayOfMay) },
    { label: 'July 4', day: mostRecent((y) => `${y}-07-04`) },
    { label: 'Labor Day', day: mostRecent(firstMondayOfSep) },
  ]
  const seen = new Set<string>()
  return raw.filter((p) => {
    if (p.day < RECORD_START_DAY || p.day > today || seen.has(p.day)) return false
    seen.add(p.day)
    return true
  })
}

/**
 * Landlog homepage:
 * 1. Slim park jump bar + quick links to top National Parks.
 * 2. Above the fold: focused US map defaulting to the 63 National Parks and
 *    Closures & Danger (with one-click All units / All categories toggles),
 *    paired with a high-signal recent Closures & Danger ledger.
 * 3. Below the fold: interactive ParkTimeline showcase across National Parks,
 *    plus inline Park + Date lookup and Top archive topics.
 */
export default function HomeDashboard({
  mapParks,
  allParkCoords = [],
  npParkCoords = [],
  months,
  dispatch,
  parksForDatalist,
  timelineParks = [],
  topTopics = [],
  now,
}: {
  mapParks: HistoricalMapParkItem[]
  allParkCoords?: { code: string; x: number; y: number }[]
  npParkCoords?: { code: string; x: number; y: number }[]
  months: string[]
  dispatch: DispatchItem[]
  parksForDatalist: { code: string; name: string }[]
  timelineParks?: HomeTimelinePark[]
  topTopics?: HomeTopicItem[]
  now: string
}) {
  const router = useRouter()
  const hasNPs = useMemo(() => mapParks.some((p) => p.isNationalPark), [mapParks])
  const [unitScope, setUnitScope] = useState<'np' | 'all'>(hasNPs ? 'np' : 'all')
  const [windowKey, setWindowKey] = useState<MapWindowKey>('now')
  const [monthIdx, setMonthIdx] = useState<number | null>(null)
  const [selectedCategory, setSelectedCategory] = useState<MapCategoryFilter>('severe')

  const defaultTimelineCode = timelineParks[0]?.code ?? parksForDatalist[0]?.code ?? ''
  const [timelineCode, setTimelineCode] = useState<string>(defaultTimelineCode)

  const today = now.slice(0, 10)
  const datePresets = useMemo(() => buildDatePresets(today), [today])
  const [lookupParkCode, setLookupParkCode] = useState<string>(defaultTimelineCode)
  const [lookupDate, setLookupDate] = useState<string>(datePresets[0]?.day ?? today)

  const scopedMapParks = useMemo(
    () => (unitScope === 'np' && hasNPs ? mapParks.filter((p) => p.isNationalPark) : mapParks),
    [mapParks, unitScope, hasNPs]
  )
  const scopedRefCoords = unitScope === 'np' && npParkCoords.length > 0 ? npParkCoords : allParkCoords
  const refUnitsLabel =
    unitScope === 'np' && npParkCoords.length > 0
      ? `${fmt(npParkCoords.length)} National Parks`
      : `${fmt(allParkCoords.length)} NPS units`

  const categoryCounts = useMemo(() => {
    const counts: Record<CategoryKey, number> = { closure: 0, danger: 0, caution: 0, info: 0, other: 0 }
    for (const p of scopedMapParks) {
      const q = quadForSlice(p, windowKey, monthIdx)
      counts.closure += countFromQuad(q, 'closure')
      counts.danger += countFromQuad(q, 'danger')
      counts.caution += countFromQuad(q, 'caution')
      counts.info += countFromQuad(q, 'info')
    }
    return counts
  }, [scopedMapParks, windowKey, monthIdx])

  const filteredDispatch = useMemo(() => {
    return dispatch.filter((item) => {
      if (selectedCategory === 'all') return true
      if (selectedCategory === 'severe') return item.categoryKey === 'closure' || item.categoryKey === 'danger'
      return item.categoryKey === selectedCategory
    })
  }, [dispatch, selectedCategory])

  const shownDispatch = filteredDispatch.slice(0, 7)

  const ledgerHeading =
    selectedCategory === 'severe'
      ? 'Recent closures & danger'
      : selectedCategory === 'all'
        ? 'Latest alerts'
        : `Recent ${SHORT[selectedCategory].toLowerCase()}`

  const changesHref =
    selectedCategory === 'closure' ||
    selectedCategory === 'danger' ||
    selectedCategory === 'caution' ||
    selectedCategory === 'info'
      ? `/changes?category=${selectedCategory}`
      : '/changes'

  const quickParks = useMemo(() => timelineParks.slice(0, 6), [timelineParks])
  const lookupParkObj = useMemo(
    () => parksForDatalist.find((p) => p.code === lookupParkCode) ?? parksForDatalist[0] ?? null,
    [parksForDatalist, lookupParkCode]
  )
  const maxTopicAlerts = Math.max(1, ...topTopics.map((t) => t.alerts))

  const handleToggleCat = (key: CategoryKey) => {
    setSelectedCategory((prev) => (prev === key ? 'all' : key))
  }

  const handleLookupSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    if (!lookupParkObj || !lookupDate) return
    router.push(`/parks/${lookupParkObj.code}/on/${lookupDate}`)
  }

  return (
    <div>
      {/* Direct park jump bar + quick National Park links */}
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
        {quickParks.length > 0 && (
          <div className="mt-2 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 text-xs">
            <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
              <span className="font-mono text-[0.68rem] uppercase tracking-wide text-ink-muted">Parks</span>
              {quickParks.map((p) => (
                <Link
                  key={p.code}
                  href={parkPath(p.code)}
                  className="text-ink-muted no-underline hover:text-ink hover:underline"
                >
                  {shortParkName(p.name)}
                </Link>
              ))}
            </div>
            <Link href="/parks" className="shrink-0 text-ink-muted no-underline hover:text-ink hover:underline">
              All {fmt(parksForDatalist.length)} units →
            </Link>
          </div>
        )}
      </form>

      {/* Above the fold: Focused US map + high-signal closures/danger ledger */}
      <div className="grid gap-8 lg:grid-cols-[1.52fr_1fr] lg:items-start lg:gap-9">
        <section aria-label="United States park alert map">
          {/* Category legend/filter + National Parks / All units scope */}
          <div className="mb-3 flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-b border-rule pb-2.5">
            <div
              role="group"
              aria-label="Filter map and recent alerts by category"
              className="flex flex-wrap items-center gap-x-3.5 gap-y-1 font-mono text-xs tabular"
            >
              {CATEGORY_ORDER.map((key) => {
                const isIncluded =
                  selectedCategory === 'all' ||
                  selectedCategory === key ||
                  (selectedCategory === 'severe' && (key === 'closure' || key === 'danger'))
                const isPinnedSingle = selectedCategory === key
                return (
                  <button
                    key={key}
                    type="button"
                    aria-pressed={isPinnedSingle}
                    onClick={() => handleToggleCat(key)}
                    className={`inline-flex cursor-pointer items-center gap-1.5 transition-opacity hover:text-ink ${
                      isPinnedSingle
                        ? 'font-semibold text-ink underline decoration-2 underline-offset-4'
                        : isIncluded
                          ? 'text-ink'
                          : 'text-ink-muted opacity-40 hover:opacity-100'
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
                  className="cursor-pointer text-[0.72rem] text-ink-muted underline decoration-rule underline-offset-2 hover:text-ink"
                >
                  All
                </button>
              )}
            </div>

            {hasNPs && (
              <div role="group" aria-label="Park scope" className="inline-flex shrink-0 border border-rule bg-surface text-[0.72rem]">
                <button
                  type="button"
                  aria-pressed={unitScope === 'np'}
                  onClick={() => setUnitScope('np')}
                  className={`cursor-pointer px-2 py-0.5 font-medium transition-colors ${
                    unitScope === 'np' ? 'bg-band text-band-ink' : 'text-ink-muted hover:text-ink'
                  }`}
                >
                  National Parks
                </button>
                <button
                  type="button"
                  aria-pressed={unitScope === 'all'}
                  onClick={() => setUnitScope('all')}
                  className={`cursor-pointer border-l border-rule px-2 py-0.5 font-medium transition-colors ${
                    unitScope === 'all' ? 'bg-band text-band-ink' : 'text-ink-muted hover:text-ink'
                  }`}
                >
                  All units
                </button>
              </div>
            )}
          </div>

          {scopedMapParks.length > 0 ? (
            <HistoricalParkMap
              parks={scopedMapParks}
              allParkCoords={scopedRefCoords}
              refUnitsLabel={refUnitsLabel}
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
            <h2 id="dispatch-heading" className="text-base font-semibold leading-tight">
              {ledgerHeading}
            </h2>
            <div role="group" aria-label="Recent alerts filter" className="inline-flex items-baseline gap-2.5 text-xs">
              <button
                type="button"
                aria-pressed={selectedCategory === 'severe'}
                onClick={() => setSelectedCategory('severe')}
                className={`cursor-pointer transition-colors ${
                  selectedCategory === 'severe'
                    ? 'font-semibold text-ink underline decoration-band-accent decoration-2 underline-offset-4'
                    : 'text-ink-muted hover:text-ink'
                }`}
              >
                Major
              </button>
              <button
                type="button"
                aria-pressed={selectedCategory === 'all'}
                onClick={() => setSelectedCategory('all')}
                className={`cursor-pointer transition-colors ${
                  selectedCategory === 'all'
                    ? 'font-semibold text-ink underline decoration-band-accent decoration-2 underline-offset-4'
                    : 'text-ink-muted hover:text-ink'
                }`}
              >
                All
              </button>
            </div>
          </div>

          {shownDispatch.length === 0 ? (
            <p className="py-8 text-sm text-ink-muted">
              No recent alerts match this filter.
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
              All alerts →
            </Link>
            <Link href="/trends" className="text-ink-muted no-underline hover:text-ink hover:underline">
              Trends →
            </Link>
          </div>
        </section>
      </div>

      {/* Below the fold: Signature interactive ParkTimeline showcase */}
      {timelineParks.length > 0 && (
        <HomeTimelinePreview
          parks={timelineParks}
          now={now}
          selectedCode={timelineCode}
          onSelectPark={(code) => {
            setTimelineCode(code)
            setLookupParkCode(code)
          }}
        />
      )}

      {/* Archive utilities: Park + Date lookup & Top topics */}
      <div className="mt-14 grid gap-10 lg:grid-cols-[1.08fr_1fr] lg:items-start">
        <section aria-labelledby="home-lookup-heading">
          <div className="mb-3 border-b border-rule-strong pb-2">
            <h2 id="home-lookup-heading" className="text-lg font-semibold">
              Look up a date
            </h2>
          </div>
          <p className="mb-4 text-sm text-ink-muted">
            Check every alert that was posted at a park on any day since Jan 2, 2026.
          </p>

          <form onSubmit={handleLookupSubmit} className="space-y-3">
            <div className="grid gap-3 sm:grid-cols-[1.3fr_0.9fr_auto] sm:items-end">
              <div>
                <label htmlFor="home-lookup-park" className="block font-mono text-[0.7rem] font-medium uppercase tracking-wide text-ink-muted">
                  Park
                </label>
                <div className="mt-1">
                  <ParkCombobox
                    key={lookupParkObj?.code ?? 'default'}
                    id="home-lookup-park"
                    name="lookupPark"
                    parks={parksForDatalist}
                    defaultValue={lookupParkObj?.name ?? ''}
                    placeholder="Choose a park"
                    onSelectPark={(p) => setLookupParkCode(p.code)}
                    inputClassName="field-control text-sm"
                  />
                </div>
              </div>
              <label className="block font-mono text-[0.7rem] font-medium uppercase tracking-wide text-ink-muted">
                Date
                <input
                  type="date"
                  value={lookupDate}
                  min={RECORD_START_DAY}
                  max={today}
                  required
                  onChange={(e) => setLookupDate(e.target.value)}
                  className="field-control mt-1 font-sans text-sm"
                />
              </label>
              <button type="submit" className="btn-primary w-full sm:w-auto">
                Look up
              </button>
            </div>
          </form>

          {lookupParkObj && datePresets.length > 0 && (
            <div className="mt-3 flex flex-wrap items-baseline gap-x-3 gap-y-1 text-xs">
              <span className="font-mono text-[0.68rem] uppercase tracking-wide text-ink-muted">
                {shortParkName(lookupParkObj.name)} on
              </span>
              {datePresets.map((p) => (
                <Link
                  key={p.day}
                  href={`/parks/${lookupParkObj.code}/on/${p.day}`}
                  className="text-ink-muted no-underline hover:text-ink hover:underline"
                >
                  {p.label}
                </Link>
              ))}
            </div>
          )}
        </section>

        {topTopics.length > 0 && (
          <section aria-labelledby="home-topics-heading">
            <div className="mb-3 flex items-baseline justify-between gap-2 border-b border-rule-strong pb-2">
              <h2 id="home-topics-heading" className="text-lg font-semibold">
                Top topics
              </h2>
              <Link href="/trends#season" className="text-xs text-ink-muted no-underline hover:text-ink hover:underline">
                Seasonal maps →
              </Link>
            </div>

            <ol className="divide-y divide-rule border-b border-rule text-sm">
              {topTopics.map((t) => {
                const barW = (t.alerts / maxTopicAlerts) * 100
                return (
                  <li key={t.label} className="py-2">
                    <Link
                      href={`/search?q=${encodeURIComponent(t.search)}`}
                      className="group flex items-center gap-3 no-underline"
                    >
                      <span className="w-36 shrink-0 truncate font-medium text-ink group-hover:underline">
                        {t.label}
                      </span>
                      <span className="h-2 flex-1 bg-paper-raised" aria-hidden="true">
                        <span
                          className="block h-full bg-chart/85 transition-opacity group-hover:opacity-80"
                          style={{ width: `${barW}%`, minWidth: '3px' }}
                        />
                      </span>
                      <span className="w-28 shrink-0 text-right font-mono text-xs text-ink-muted tabular">
                        <strong className="font-medium text-ink">{fmt(t.alerts)}</strong> · {fmt(t.parks)}{' '}
                        {t.parks === 1 ? 'park' : 'parks'}
                      </span>
                    </Link>
                  </li>
                )
              })}
            </ol>

            <div className="mt-3 flex items-center justify-between text-xs">
              <Link href="/trends" className="font-medium no-underline hover:underline">
                Explore full trends →
              </Link>
              <Link href="/search" className="text-ink-muted no-underline hover:text-ink hover:underline">
                Search archive →
              </Link>
            </div>
          </section>
        )}
      </div>
    </div>
  )
}
