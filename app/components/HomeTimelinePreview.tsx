'use client'

import Link from '@/app/components/Link'
import { useMemo, useState } from 'react'
import ParkCombobox from '@/app/components/ParkCombobox'
import { CATEGORY_ORDER, type CategoryKey } from '@/lib/categories'
import { titleStem } from '@/lib/insights'
import { alertPath, parkPath } from '@/lib/paths'
import { formatInstantDay } from '@/lib/time'
import { durationLabel } from '@/lib/timeline'

const DAY_MS = 86_400_000
const AFTER_DAYS = 14
const MAX_ROWS = 8

export interface HomeTimelineAlert {
  id: string
  title: string
  category: CategoryKey
  start: string
  end: string
  ongoing: boolean
  endKnown: boolean
  startCensored: boolean
}

export interface HomeTimelinePark {
  code: string
  name: string
  states?: string
  activeCount: number
  totalCount: number
  alerts: HomeTimelineAlert[]
}

interface Lane {
  stem: string
  key: CategoryKey
  latest: HomeTimelineAlert
  items: HomeTimelineAlert[]
  durationDays: number
  /** False when the longest item's removal was never observed. */
  durationKnown: boolean
  firstStart: string
}

const CAT_RANK: Record<CategoryKey, number> = {
  closure: 0,
  danger: 1,
  caution: 2,
  info: 3,
  other: 4,
}

function shortParkTab(name: string): string {
  return name
    .replace(/\s+National\s+Park\s+and\s+Preserve$/i, '')
    .replace(/\s+National\s+Park$/i, '')
    .replace(/\s+National\s+and\s+State\s+Parks$/i, '')
    .replace(/Sequoia\s*&\s*Kings Canyon/i, 'Sequoia & Kings')
    .replace(/Great Smoky Mountains/i, 'Great Smoky Mtns')
    .trim()
}

/**
 * Interactive historical alert timeline showcase on the homepage:
 * lets visitors pick any featured National Park (or search any NP in the
 * archive) and immediately see a full year of active & expired alert spans
 * directly on the paper canvas.
 */
export default function HomeTimelinePreview({
  parks,
  now,
  selectedCode,
  onSelectPark,
}: {
  parks: HomeTimelinePark[]
  now: string
  selectedCode: string
  onSelectPark: (code: string) => void
}) {
  const [sortMode, setSortMode] = useState<'longest' | 'recent'>('longest')
  const [inspectedStem, setInspectedStem] = useState<string | null>(null)

  const featuredTabs = useMemo(() => parks.slice(0, 6), [parks])
  const parkOptions = useMemo(
    () => parks.map((p) => ({ code: p.code, name: p.name })).sort((a, b) => a.name.localeCompare(b.name)),
    [parks]
  )

  const activePark = useMemo(
    () => parks.find((p) => p.code === selectedCode) ?? parks[0] ?? null,
    [parks, selectedCode]
  )

  const end = useMemo(() => new Date(now).getTime(), [now])
  const start = end - 365 * DAY_MS
  const pctNum = (t: number) => ((Math.min(Math.max(t, start), end) - start) / (end - start)) * 100
  const pct = (t: number) => `${pctNum(t).toFixed(3)}%`

  const ticks = useMemo(() => {
    const out: { label: string; at: number }[] = []
    const m = new Date(start)
    m.setUTCDate(1)
    m.setUTCMonth(m.getUTCMonth() + 1)
    while (m.getTime() < end) {
      out.push({
        at: m.getTime(),
        label:
          m.toLocaleDateString('en-US', { month: 'short', timeZone: 'UTC' }) +
          (m.getUTCMonth() === 0 ? ` '${String(m.getUTCFullYear()).slice(-2)}` : ''),
      })
      m.setUTCMonth(m.getUTCMonth() + 1)
    }
    return out
  }, [start, end])

  const { allLanes, shownLanes } = useMemo(() => {
    if (!activePark) return { allLanes: [] as Lane[], shownLanes: [] as Lane[] }
    const byStem = new Map<string, Lane>()

    for (const a of activePark.alerts) {
      const shownEnd = new Date(a.end).getTime() + (a.endKnown ? 0 : AFTER_DAYS * DAY_MS)
      if (shownEnd < start) continue
      const stem = titleStem(a.title)
      const keyLower = stem.toLowerCase()
      const days = Math.max(0, Math.round((Date.parse(a.end) - Date.parse(a.start)) / DAY_MS))
      const existing = byStem.get(keyLower)
      if (!existing) {
        byStem.set(keyLower, {
          stem,
          key: a.category,
          latest: a,
          items: [a],
          durationDays: days,
          durationKnown: a.endKnown,
          firstStart: a.start,
        })
      } else {
        existing.items.push(a)
        if (days > existing.durationDays) {
          existing.durationDays = days
          existing.durationKnown = a.endKnown
        }
        if (a.start < existing.firstStart) existing.firstStart = a.start
        if (a.end > existing.latest.end || (a.ongoing && !existing.latest.ongoing)) {
          existing.latest = a
          existing.key = a.category
        }
      }
    }

    const list = [...byStem.values()]
    list.sort((a, b) => {
      if (sortMode === 'recent') {
        return (
          Number(b.latest.ongoing) - Number(a.latest.ongoing) ||
          b.latest.end.localeCompare(a.latest.end) ||
          CAT_RANK[a.key] - CAT_RANK[b.key]
        )
      }
      return (
        CAT_RANK[a.key] - CAT_RANK[b.key] ||
        b.durationDays - a.durationDays ||
        b.firstStart.localeCompare(a.firstStart)
      )
    })

    return { allLanes: list, shownLanes: list.slice(0, MAX_ROWS) }
  }, [activePark, start, sortMode])

  if (!activePark) return null

  const inspected = inspectedStem ? shownLanes.find((l) => l.stem === inspectedStem) ?? null : null
  const inTabs = featuredTabs.some((t) => t.code === activePark.code)

  return (
    <section aria-labelledby="timeline-showcase-heading" className="mt-14">
      <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2 border-b border-rule-strong pb-2">
        <div className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5">
          <h2 id="timeline-showcase-heading" className="text-lg font-semibold">
            Alert history by park
          </h2>
          <span className="text-xs text-ink-muted">
            NPS deletes alerts when they expire; Landlog keeps when each was active.
          </span>
        </div>
        <Link href="/parks" className="shrink-0 text-xs text-ink-muted no-underline hover:text-ink hover:underline">
          All parks →
        </Link>
      </div>

      {/* Park selector tabs + combobox for any National Park */}
      <div className="mb-4 flex flex-wrap items-center justify-between gap-x-6 gap-y-2 border-b border-rule pb-2.5">
        <div role="tablist" aria-label="Featured National Parks" className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-sm">
          {featuredTabs.map((p) => {
            const active = p.code === activePark.code
            return (
              <button
                key={p.code}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => {
                  onSelectPark(p.code)
                  setInspectedStem(null)
                }}
                className={`cursor-pointer transition-colors ${
                  active
                    ? 'font-semibold text-ink underline decoration-band-accent decoration-2 underline-offset-[6px]'
                    : 'text-ink-muted hover:text-ink'
                }`}
              >
                {shortParkTab(p.name)}
              </button>
            )
          })}
          {!inTabs && (
            <span className="font-semibold text-ink underline decoration-band-accent decoration-2 underline-offset-[6px]">
              {shortParkTab(activePark.name)}
            </span>
          )}
        </div>

        <div className="flex items-center gap-2">
          {parks.length > featuredTabs.length && (
            <div className="w-40">
              <label htmlFor="home-timeline-park" className="sr-only">
                Switch park
              </label>
              <ParkCombobox
                id="home-timeline-park"
                name="timelinePark"
                parks={parkOptions}
                placeholder="Other park…"
                clearOnSelect
                onSelectPark={(p) => {
                  onSelectPark(p.code)
                  setInspectedStem(null)
                }}
                inputClassName="field-control !min-h-0 py-1 px-2 text-xs"
                menuClassName="right-0 w-72 max-w-[calc(100vw-2rem)]"
              />
            </div>
          )}

          <div role="group" aria-label="Sort timeline subjects" className="inline-flex shrink-0 border border-rule bg-surface text-xs">
            {(
              [
                ['longest', 'By severity'],
                ['recent', 'Most recent'],
              ] as const
            ).map(([m, label], idx) => (
              <button
                key={m}
                type="button"
                aria-pressed={sortMode === m}
                onClick={() => setSortMode(m)}
                className={`cursor-pointer px-2 py-1 font-medium transition-colors ${idx > 0 ? 'border-l border-rule' : ''} ${
                  sortMode === m ? 'bg-band text-band-ink' : 'text-ink-muted hover:text-ink'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
      </div>

      <figure onMouseLeave={() => setInspectedStem(null)}>
        {/* Live hover readout / active park summary */}
        <div className="mb-2.5 flex min-h-5 flex-wrap items-baseline justify-between gap-2 font-mono text-xs tabular" aria-live="polite">
          {inspected ? (
            <span className="flex flex-wrap items-center gap-x-2 text-ink">
              <span
                aria-hidden="true"
                className="h-2 w-2 shrink-0 rounded-full"
                style={{ background: `var(--cat-${inspected.key})` }}
              />
              <strong className="font-sans font-semibold">{inspected.stem}</strong>
              <span className="text-ink-muted">
                {durationLabel(inspected.durationDays, inspected.durationKnown)} · first seen {formatInstantDay(inspected.firstStart)}
                {inspected.latest.ongoing ? ' · active now' : ''}
              </span>
              <Link
                href={alertPath(activePark.code, inspected.latest.id, inspected.latest.title)}
                className="font-sans font-medium no-underline hover:underline"
              >
                Open →
              </Link>
            </span>
          ) : (
            <span className="text-ink-muted">
              <strong className="font-sans font-semibold text-ink">{activePark.name}</strong>
              {activePark.states ? ` (${activePark.states.replaceAll(',', ', ')})` : ''} · {activePark.activeCount} active ·{' '}
              {activePark.totalCount} recorded
            </span>
          )}
          <div className="hidden items-center gap-3 text-[0.68rem] text-ink-muted sm:flex" aria-hidden="true">
            {CATEGORY_ORDER.map((k) => (
              <span key={k} className="inline-flex items-center gap-1 capitalize">
                <span className="h-2 w-2 rounded-full" style={{ background: `var(--cat-${k})` }} />
                {k === 'info' ? 'Info' : k}
              </span>
            ))}
          </div>
        </div>

        {/* 12-month horizontal axis */}
        <div aria-hidden="true" className="h-6 border-b border-rule-strong sm:ml-[38%]">
          <div className="relative h-full">
            {ticks.map((mo, i) => {
              const frac = (mo.at - start) / (end - start)
              const show = i % 2 === 0 && frac > 0.05 && frac < 0.86
              return show ? (
                <span
                  key={mo.at}
                  className="absolute top-0 -translate-x-1/2 whitespace-nowrap font-mono text-[0.7rem] text-ink-muted tabular"
                  style={{ left: pct(mo.at) }}
                >
                  {mo.label}
                </span>
              ) : null
            })}
            <span className="absolute right-0 top-0 font-mono text-[0.68rem] font-semibold uppercase tracking-wide text-band-accent">
              Today
            </span>
          </div>
        </div>

        {/* Subject bars */}
        <ul>
          {shownLanes.map((lane) => {
            const href = alertPath(activePark.code, lane.latest.id, lane.latest.title)
            const isHov = inspectedStem === lane.stem
            const desc = `${lane.stem}: ${durationLabel(lane.durationDays, lane.durationKnown)} span, first seen ${formatInstantDay(lane.firstStart)}.`
            return (
              <li
                key={lane.stem}
                onMouseEnter={() => setInspectedStem(lane.stem)}
                className={`group flex flex-col border-b border-rule/60 py-2 text-sm transition-colors sm:flex-row sm:items-center sm:py-0 ${
                  isHov ? 'bg-paper-raised/60' : 'hover:bg-paper-raised/45'
                }`}
              >
                <div className="flex items-baseline justify-between gap-2 sm:w-[38%] sm:shrink-0 sm:py-1.5 sm:pr-4">
                  <span className="flex min-w-0 items-center gap-2">
                    <span
                      aria-hidden="true"
                      className="h-2 w-2 shrink-0 rounded-full"
                      style={{ background: `var(--cat-${lane.key})` }}
                    />
                    <Link
                      href={href}
                      className="truncate font-medium no-underline group-hover:underline sm:font-normal"
                      title={lane.latest.title}
                    >
                      {lane.stem}
                    </Link>
                  </span>
                  <span className="shrink-0 font-mono text-[0.68rem] text-ink-muted tabular">
                    {durationLabel(lane.durationDays, lane.durationKnown)}
                  </span>
                </div>

                <Link
                  href={href}
                  onFocus={() => setInspectedStem(lane.stem)}
                  className="relative mt-1.5 block h-5 w-full shrink-0 no-underline sm:mt-0 sm:h-6 sm:w-auto sm:flex-1"
                  title={desc}
                  aria-label={desc}
                >
                  {ticks.map((mo) => (
                    <span key={mo.at} aria-hidden="true" className="absolute top-0 h-full w-px bg-rule/50" style={{ left: pct(mo.at) }} />
                  ))}
                  <span aria-hidden="true" className="absolute right-0 top-0 h-full w-[1.5px] bg-band-accent/70" />

                  {lane.items.map((a) => {
                    const s = new Date(a.start).getTime()
                    const e = new Date(a.end).getTime()
                    return (
                      <span key={a.id} aria-hidden="true">
                        {a.startCensored && s > start && (
                          <span
                            className="absolute top-[9px] h-0 border-t border-dashed border-ink-muted sm:top-[11px]"
                            style={{ left: pct(s - 10 * DAY_MS), width: `calc(${pct(s)} - ${pct(s - 10 * DAY_MS)})` }}
                          />
                        )}
                        <span
                          className="absolute top-1 h-3 transition-opacity group-hover:opacity-85 sm:top-1.5"
                          style={{
                            left: pct(s),
                            width: `max(4px, calc(${pct(e)} - ${pct(s)}))`,
                            background: `var(--cat-${a.category})`,
                          }}
                        />
                        {!a.endKnown && (
                          <span
                            className="absolute top-[9px] h-0 border-t border-dashed sm:top-[11px]"
                            style={{
                              left: pct(e),
                              width: `calc(${pct(e + AFTER_DAYS * DAY_MS)} - ${pct(e)})`,
                              borderColor: `var(--cat-${a.category})`,
                            }}
                          />
                        )}
                      </span>
                    )
                  })}
                </Link>
              </li>
            )
          })}
        </ul>

        <figcaption className="mt-3 flex flex-wrap items-baseline justify-between gap-2 text-xs">
          <span className="font-mono text-[0.68rem] text-ink-muted">
            {shownLanes.length < allLanes.length
              ? `Showing ${shownLanes.length} of ${allLanes.length} subjects · `
              : ''}
            Dashed end: removal time unrecorded · Dashed start: live before Jan 2
          </span>
          <Link
            href={`${parkPath(activePark.code)}#year-heading`}
            className="shrink-0 font-medium no-underline hover:underline"
          >
            Open {shortParkTab(activePark.name)} full timeline →
          </Link>
        </figcaption>
      </figure>
    </section>
  )
}
