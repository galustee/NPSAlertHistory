'use client'

import Link from 'next/link'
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
import { CATEGORY_ORDER, type CategoryKey } from '@/lib/categories'
import type { CurrentSevereAlert } from '@/lib/home-list'
import { parkPath } from '@/lib/paths'
import { RECORD_START_DAY } from '@/lib/timeline'

const LIST_LENGTH = 8

const fmt = (n: number) => n.toLocaleString('en-US')
const SHORT: Record<CategoryKey, string> = {
  closure: 'Closure',
  danger: 'Danger',
  caution: 'Caution',
  info: 'Info',
  other: 'Other',
}

/** "Dec 18" for a day key. */
function shortDay(day: string): string {
  return new Date(day + 'T12:00:00Z').toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' })
}

/**
 * Homepage: find a park (or a park on a date), then what is closed or dangerous
 * now as a list, with the same alerts on a map beside it.
 */
export default function HomeDashboard({
  mapParks,
  allParkCoords = [],
  npParkCoords = [],
  months,
  severeNow,
  parksForDatalist,
  today,
}: {
  mapParks: HistoricalMapParkItem[]
  allParkCoords?: { code: string; x: number; y: number }[]
  npParkCoords?: { code: string; x: number; y: number }[]
  months: string[]
  severeNow: CurrentSevereAlert[]
  parksForDatalist: { code: string; name: string }[]
  today: string
}) {
  const hasNPs = useMemo(() => mapParks.some((p) => p.isNationalPark), [mapParks])
  const [unitScope, setUnitScope] = useState<'np' | 'all'>(hasNPs ? 'np' : 'all')
  const [windowKey, setWindowKey] = useState<MapWindowKey>('now')
  const [monthIdx, setMonthIdx] = useState<number | null>(null)
  const [category, setCategory] = useState<MapCategoryFilter>('severe')

  const npOnly = unitScope === 'np' && hasNPs
  const scopedMapParks = useMemo(
    () => (npOnly ? mapParks.filter((p) => p.isNationalPark) : mapParks),
    [mapParks, npOnly]
  )
  const scopedRefCoords = npOnly && npParkCoords.length > 0 ? npParkCoords : allParkCoords

  const categoryCounts = useMemo(() => {
    const counts: Record<CategoryKey, number> = { closure: 0, danger: 0, caution: 0, info: 0, other: 0 }
    for (const p of scopedMapParks) {
      const q = quadForSlice(p, windowKey, monthIdx)
      for (const key of CATEGORY_ORDER) counts[key] += countFromQuad(q, key)
    }
    return counts
  }, [scopedMapParks, windowKey, monthIdx])

  const scoped = useMemo(() => (npOnly ? severeNow.filter((a) => a.isNationalPark) : severeNow), [severeNow, npOnly])
  const listed = scoped.filter((a) => !a.holiday)
  const holiday = scoped.filter((a) => a.holiday)

  return (
    <div>
      <ParkLookup parks={parksForDatalist} today={today} />

      <div className="mb-5 mt-12 flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
        <h2 className="text-xl font-semibold leading-snug sm:text-2xl">Closures and danger alerts posted now</h2>
        {hasNPs && (
          <div role="group" aria-label="Which parks to show" className="inline-flex shrink-0 border border-rule text-sm">
            {(
              [
                ['np', 'National parks'],
                ['all', `All ${fmt(parksForDatalist.length)} sites`],
              ] as const
            ).map(([val, label]) => (
              <button
                key={val}
                type="button"
                aria-pressed={unitScope === val}
                onClick={() => setUnitScope(val)}
                className={`cursor-pointer px-3 py-1.5 font-medium transition-colors ${
                  unitScope === val ? 'bg-band text-band-ink' : 'text-ink-muted hover:text-ink'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        )}
      </div>

      <div className="grid gap-x-12 gap-y-10 lg:grid-cols-[1fr_1.45fr] lg:items-start">
        <section aria-label="Latest closures and danger alerts">
          {listed.length === 0 ? (
            <p className="text-sm text-ink-muted">No closures or danger alerts are posted.</p>
          ) : (
            <ol className="space-y-4">
              {listed.slice(0, LIST_LENGTH).map((a) => (
                <li key={a.id}>
                  <Link href={a.href} className="block font-semibold leading-snug no-underline hover:underline">
                    {a.title}
                  </Link>
                  <p className="mt-0.5 text-sm text-ink-muted">
                    {a.category === 'danger' && (
                      <span className="font-semibold" style={{ color: 'var(--cat-danger)' }}>
                        Danger,{' '}
                      </span>
                    )}
                    <Link href={parkPath(a.parks[0].code)} className="text-ink-muted no-underline hover:text-ink hover:underline">
                      {a.parks[0].name}
                    </Link>
                    {a.parks.length > 1 && ` and ${a.parks.length - 1} more`}, {a.updated ? 'updated ' : ''}
                    {shortDay(a.day)}
                  </p>
                </li>
              ))}
            </ol>
          )}

          {holiday.length > 0 && (
            <details className="mt-5 text-sm">
              <summary>
                {holiday.length === 1 ? '1 more is a holiday closure' : `${fmt(holiday.length)} more are holiday closures`}
              </summary>
              <ul className="mt-2 space-y-1.5 pl-[1.1em]">
                {holiday.map((a) => (
                  <li key={a.id}>
                    <Link href={a.href} className="no-underline hover:underline">
                      {a.title}
                    </Link>
                    <span className="text-ink-muted">, {a.parks[0].name}</span>
                  </li>
                ))}
              </ul>
            </details>
          )}

          <p className="mt-5 text-sm">
            {listed.length > LIST_LENGTH && (
              <span className="text-ink-muted">
                Newest {LIST_LENGTH} of {fmt(listed.length)}.{' '}
              </span>
            )}
            <Link href="/changes">See every alert</Link>
          </p>
        </section>

        <section aria-label="Map of park alerts">
          <div
            role="group"
            aria-label="Filter the map by category"
            className="mb-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm"
          >
            {CATEGORY_ORDER.map((key) => {
              const pinned = category === key
              const included =
                category === 'all' || pinned || (category === 'severe' && (key === 'closure' || key === 'danger'))
              return (
                <button
                  key={key}
                  type="button"
                  aria-pressed={included}
                  onClick={() => setCategory(pinned ? 'severe' : key)}
                  className={`inline-flex cursor-pointer items-center gap-1.5 hover:text-ink ${
                    pinned
                      ? 'font-semibold text-ink underline decoration-2 underline-offset-4'
                      : included
                        ? 'text-ink'
                        : 'text-ink-muted'
                  }`}
                >
                  <span
                    aria-hidden="true"
                    className={`h-2.5 w-2.5 shrink-0 rounded-full ${included ? '' : 'opacity-40'}`}
                    style={{ background: `var(--cat-${key})` }}
                  />
                  {SHORT[key]} <span className="tabular text-ink-muted">{fmt(categoryCounts[key])}</span>
                </button>
              )
            })}
            <button
              type="button"
              aria-pressed={category === 'all'}
              onClick={() => setCategory(category === 'all' ? 'severe' : 'all')}
              className={`cursor-pointer hover:text-ink ${
                category === 'all' ? 'font-semibold text-ink underline decoration-2 underline-offset-4' : 'text-ink-muted'
              }`}
            >
              All
            </button>
          </div>

          {scopedMapParks.length > 0 ? (
            <HistoricalParkMap
              parks={scopedMapParks}
              allParkCoords={scopedRefCoords}
              refUnitsLabel={
                npOnly ? `${fmt(scopedRefCoords.length)} national parks` : `${fmt(scopedRefCoords.length)} mapped sites`
              }
              months={months}
              category={category}
              windowKey={windowKey}
              onWindowChange={setWindowKey}
              monthIdx={monthIdx}
              onMonthIdxChange={setMonthIdx}
            />
          ) : (
            <p className="py-10 text-sm text-ink-muted">Park locations are unavailable, so the map is not shown.</p>
          )}
        </section>
      </div>
    </div>
  )
}

/** One lookup: a park opens its page, a park and a date opens that day. */
function ParkLookup({ parks, today }: { parks: { code: string; name: string }[]; today: string }) {
  const router = useRouter()
  const [code, setCode] = useState<string | null>(null)
  const [error, setError] = useState(false)

  const handleSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    const data = new FormData(e.currentTarget)
    const typed = String(data.get('q') ?? '').trim()
    const date = String(data.get('date') ?? '')
    const lower = typed.toLowerCase()
    const picked = parks.find((p) => p.code === code && p.name === typed)
    const match = picked ?? parks.find((p) => p.name.toLowerCase() === lower || p.code === lower)
    if (match) {
      router.push(date ? `/parks/${match.code}/on/${date}` : parkPath(match.code))
    } else if (typed && !date) {
      router.push(`/parks?q=${encodeURIComponent(typed)}`)
    } else {
      setError(true)
    }
  }

  return (
    <form action="/parks" role="search" onSubmit={handleSubmit} onChange={() => setError(false)}>
      <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_12rem_auto] sm:items-end">
        <div>
          <label htmlFor="park-q" className="mb-1 block text-sm font-medium">
            Park
          </label>
          <ParkCombobox
            id="park-q"
            name="q"
            parks={parks}
            placeholder="Yosemite, Gettysburg, Cape Cod"
            inputClassName="field-control min-h-11 border-rule-strong text-base"
            onSelectPark={(p) => setCode(p.code)}
          />
        </div>
        <label className="block text-sm font-medium">
          Date <span className="font-normal text-ink-muted">(optional)</span>
          <input
            type="date"
            name="date"
            min={RECORD_START_DAY}
            max={today}
            className="field-control mt-1 min-h-11 border-rule-strong text-base font-normal"
          />
        </label>
        <button type="submit" className="btn-primary min-h-11 px-6 text-base">
          Look up
        </button>
      </div>
      {error && (
        <p role="alert" className="mt-2 text-sm" style={{ color: 'var(--cat-danger)' }}>
          Pick a park from the list to look up a date.
        </p>
      )}
    </form>
  )
}
