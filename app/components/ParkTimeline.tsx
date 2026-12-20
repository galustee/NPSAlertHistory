'use client'

import Link from 'next/link'
import { useMemo, useState } from 'react'
import type { AlertRecord } from '@/lib/alert-history'
import { CATEGORY_ORDER, categoryKey, type CategoryKey } from '@/lib/categories'
import CategoryBadge from '@/app/components/CategoryBadge'
import { segmentSpanByCategory } from '@/lib/data-science'
import { titleStem } from '@/lib/insights'
import { alertPath } from '@/lib/paths'
import { formatInstantDay } from '@/lib/time'
import { alertSpan, type Span } from '@/lib/timeline'

const DAY_MS = 86_400_000
const AFTER_DAYS = 14

const GROUP_LABEL: Record<CategoryKey, string> = {
  closure: 'Closures',
  danger: 'Danger',
  caution: 'Caution',
  info: 'Information',
  other: 'Other',
}

const SHORT_LABEL: Record<CategoryKey, string> = {
  closure: 'Closure',
  danger: 'Danger',
  caution: 'Caution',
  info: 'Info',
  other: 'Other',
}

interface Lane {
  stem: string
  key: CategoryKey
  latest: AlertRecord
  items: { alert: AlertRecord; span: Span }[]
  totalVersions: number
  durationDays: number
  catShifts: number
}

type SortMode = 'chrono' | 'longest' | 'edited'

/**
 * Responsive alert history timeline for an individual park:
 * - Splits each bar into contiguous category-colored segments whenever NPS
 *   escalated or downgraded the alert mid-lifespan (e.g. Caution -> Closure).
 * - Shows dashed leading stubs for pre-Jan-2 left-censored starts and dashed
 *   trailing lines for Era 1 unrecorded removal times.
 * - Supports 90d / 12m window switching, category filtering, and sorting.
 */
export default function ParkTimeline({ records, parkCode, now }: { records: AlertRecord[]; parkCode: string; now: string }) {
  const [rangeDays, setRangeDays] = useState<90 | 365>(365)
  const [catFilter, setCatFilter] = useState<CategoryKey | 'all'>('all')
  const [sortMode, setSortMode] = useState<SortMode>('chrono')
  const [inspectedStem, setInspectedStem] = useState<string | null>(null)

  const end = useMemo(() => new Date(now).getTime(), [now])
  const start = end - rangeDays * DAY_MS
  const pctNum = (t: number) => ((Math.min(Math.max(t, start), end) - start) / (end - start)) * 100
  const pct = (t: number) => `${pctNum(t).toFixed(3)}%`

  const ticks = useMemo(() => {
    const out: { label: string; at: number }[] = []
    if (rangeDays === 365) {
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
    } else {
      for (const offset of [75, 50, 25]) {
        const d = new Date(end - offset * DAY_MS)
        out.push({
          at: d.getTime(),
          label: d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' }),
        })
      }
    }
    return out
  }, [start, end, rangeDays])

  const { groups, allLanes, availableCats } = useMemo(() => {
    const lanes = new Map<string, Lane>()
    for (const alert of records) {
      const span = alertSpan(alert, now)
      const shownEnd = new Date(span.end).getTime() + (span.endKnown ? 0 : AFTER_DAYS * DAY_MS)
      if (shownEnd < start) continue
      const stem = titleStem(alert.current.title)
      const existing = lanes.get(stem.toLowerCase())
      const segs = segmentSpanByCategory(alert.versions, span)
      const shifts = Math.max(0, segs.length - 1)
      const alertDays = Math.max(0, Math.round((Date.parse(span.end) - Date.parse(span.start)) / DAY_MS))
      if (!existing) {
        lanes.set(stem.toLowerCase(), {
          stem,
          key: categoryKey(alert.current.category),
          latest: alert,
          items: [{ alert, span }],
          totalVersions: alert.versions.length,
          durationDays: alertDays,
          catShifts: shifts,
        })
      } else {
        existing.items.push({ alert, span })
        existing.totalVersions += alert.versions.length
        existing.durationDays = Math.max(existing.durationDays, alertDays)
        existing.catShifts += shifts
        if (alert.current.seenAt > existing.latest.current.seenAt) {
          existing.latest = alert
          existing.key = categoryKey(alert.current.category)
        }
      }
    }

    const all = [...lanes.values()]
    const avail = new Set<CategoryKey>(all.map((l) => l.key))
    const filtered = catFilter === 'all' ? all : all.filter((l) => l.key === catFilter)

    const sorter = (a: Lane, b: Lane) => {
      if (sortMode === 'longest') return b.durationDays - a.durationDays || firstStart(a).localeCompare(firstStart(b))
      if (sortMode === 'edited') return b.totalVersions - a.totalVersions || b.durationDays - a.durationDays
      return firstStart(a).localeCompare(firstStart(b))
    }

    if (sortMode === 'chrono') {
      const grouped = [...CATEGORY_ORDER, 'other' as const]
        .map((key) => ({ key, lanes: filtered.filter((l) => l.key === key).sort(sorter) }))
        .filter((g) => g.lanes.length > 0)
      return { groups: grouped, allLanes: filtered, availableCats: avail }
    }

    return {
      groups: filtered.length > 0 ? [{ key: 'all' as const, lanes: [...filtered].sort(sorter) }] : [],
      allLanes: filtered,
      availableCats: avail,
    }
  }, [records, now, start, catFilter, sortMode])

  const inspected = useMemo(
    () => (inspectedStem ? allLanes.find((l) => l.stem === inspectedStem) ?? null : null),
    [allLanes, inspectedStem]
  )

  return (
    <figure className="border border-rule bg-surface p-4 sm:p-5" onMouseLeave={() => setInspectedStem(null)}>
      {/* Top toolbar: live readout + window / sort / category controls */}
      <div className="mb-3 flex flex-col gap-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="min-h-6 flex-1 font-mono text-xs tabular" aria-live="polite">
            {inspected ? (
              <span className="flex flex-wrap items-center gap-x-2 text-ink">
                <strong className="font-sans font-semibold">{inspected.stem}</strong>
                <span className="text-ink-muted">
                  {inspected.durationDays}d · {inspected.totalVersions}v
                  {inspected.catShifts > 0 ? ` · ${inspected.catShifts} severity ${inspected.catShifts === 1 ? 'change' : 'changes'}` : ''}
                  {' · '}
                  {formatInstantDay(firstStart(inspected))}
                  {inspected.latest.isActive ? ' · active' : ''}
                </span>
                <Link href={alertPath(parkCode, inspected.latest.npsAlertId, inspected.latest.current.title)} className="font-sans font-medium no-underline hover:underline">
                  Open →
                </Link>
              </span>
            ) : (
              <span className="text-ink-muted">
                {allLanes.length} {allLanes.length === 1 ? 'subject' : 'subjects'}
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div role="group" aria-label="Sort timeline rows" className="inline-flex shrink-0 border border-rule bg-paper text-xs">
              {(
                [
                  ['chrono', 'By group'],
                  ['longest', 'Longest'],
                  ['edited', 'Most edited'],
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

            <div role="group" aria-label="Timeline window" className="inline-flex shrink-0 border border-rule bg-paper text-xs">
              {(
                [
                  [90, '90d'],
                  [365, '12m'],
                ] as const
              ).map(([days, label], idx) => (
                <button
                  key={days}
                  type="button"
                  aria-pressed={rangeDays === days}
                  onClick={() => setRangeDays(days)}
                  className={`cursor-pointer px-2.5 py-1 font-medium transition-colors ${idx > 0 ? 'border-l border-rule' : ''} ${
                    rangeDays === days ? 'bg-band text-band-ink' : 'text-ink-muted hover:text-ink'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {availableCats.size > 1 && (
          <div role="group" aria-label="Filter timeline by category" className="flex flex-wrap items-center gap-1.5 text-[0.72rem]">
            <button
              type="button"
              aria-pressed={catFilter === 'all'}
              onClick={() => setCatFilter('all')}
              className={`cursor-pointer border px-2 py-0.5 font-medium transition-colors ${
                catFilter === 'all' ? 'border-band bg-band text-band-ink' : 'border-rule bg-paper text-ink-muted hover:text-ink'
              }`}
            >
              All
            </button>
            {CATEGORY_ORDER.filter((k) => availableCats.has(k)).map((k) => (
              <button
                key={k}
                type="button"
                aria-pressed={catFilter === k}
                onClick={() => setCatFilter((prev) => (prev === k ? 'all' : k))}
                className={`inline-flex cursor-pointer items-center gap-1.5 border px-2 py-0.5 font-medium transition-colors ${
                  catFilter === k ? 'border-rule-strong bg-paper-raised text-ink' : 'border-rule bg-paper text-ink-muted hover:text-ink'
                }`}
              >
                <span className="h-2 w-2 shrink-0" style={{ background: `var(--cat-${k})` }} aria-hidden="true" />
                {SHORT_LABEL[k]}
              </button>
            ))}
          </div>
        )}
      </div>

      {groups.length === 0 ? (
        <p className="py-6 text-sm text-ink-muted">None in the last {rangeDays === 90 ? '90 days' : '12 months'}.</p>
      ) : (
        <>
          <div aria-hidden="true" className="h-6 border-b border-rule-strong sm:ml-[34%]">
            <div className="relative h-full">
              {ticks.map((mo, i) => {
                const frac = (mo.at - start) / (end - start)
                const show = (rangeDays === 90 || i % 2 === 0) && frac > 0.05 && frac < 0.84
                return show ? (
                  <span
                    key={mo.at}
                    className="absolute top-0 -translate-x-1/2 whitespace-nowrap text-xs text-ink-muted tabular"
                    style={{ left: pct(mo.at) }}
                  >
                    {mo.label}
                  </span>
                ) : null
              })}
              <span className="absolute right-0 top-0 text-[0.7rem] font-semibold uppercase tracking-wide text-band-accent">
                Today
              </span>
            </div>
          </div>

          {groups.map((g) => (
            <section key={g.key} aria-label={g.key === 'all' ? 'All matching subjects' : GROUP_LABEL[g.key]}>
              {g.key !== 'all' && (
                <h3 className="mb-1.5 mt-4 text-sm">
                  <CategoryBadge category={g.key === 'info' ? 'Information' : g.key === 'closure' ? 'Park Closure' : g.key} />
                </h3>
              )}
              <ul className={g.key === 'all' ? 'mt-2' : ''}>
                {g.lanes.map((lane) => {
                  const desc = `${lane.stem}: ${lane.items.length} alert${lane.items.length === 1 ? '' : 's'}, ${lane.totalVersions} version${lane.totalVersions === 1 ? '' : 's'}, ${lane.durationDays}d span, first seen ${formatInstantDay(firstStart(lane))}.`
                  const href = alertPath(parkCode, lane.latest.npsAlertId, lane.latest.current.title)
                  const isHov = inspectedStem === lane.stem
                  return (
                    <li
                      key={lane.stem}
                      onMouseEnter={() => setInspectedStem(lane.stem)}
                      className={`group flex flex-col border-b border-rule/60 py-2 text-sm transition-colors last:border-b-0 sm:flex-row sm:items-center sm:py-0 ${
                        isHov ? 'bg-paper-raised/60' : 'hover:bg-paper-raised/45'
                      }`}
                    >
                      <div className="flex items-baseline justify-between gap-2 sm:w-[34%] sm:shrink-0 sm:py-1.5 sm:pr-3">
                        <Link
                          href={href}
                          className="truncate font-medium no-underline group-hover:underline sm:font-normal"
                          title={lane.latest.current.title}
                        >
                          {lane.stem}
                        </Link>
                        <span className="shrink-0 font-mono text-[0.68rem] text-ink-muted tabular">
                          {lane.durationDays}d{lane.totalVersions > 1 ? ` · ${lane.totalVersions}v` : ''}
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

                        {lane.items.map(({ alert, span }) => {
                          const s = new Date(span.start).getTime()
                          const e = new Date(span.end).getTime()
                          const segs = segmentSpanByCategory(alert.versions, span)
                          return (
                            <span key={alert.npsAlertId} aria-hidden="true">
                              {/* Dashed leading stub if already live before Jan 2, 2026 */}
                              {span.startCensored && s > start && (
                                <span
                                  className="absolute top-[9px] h-0 border-t border-dashed border-ink-muted sm:top-[11px]"
                                  style={{ left: pct(s - 10 * DAY_MS), width: `calc(${pct(s)} - ${pct(s - 10 * DAY_MS)})` }}
                                />
                              )}
                              {/* Category-segmented duration bar */}
                              {segs.map((seg, idx) => (
                                <span
                                  key={`${seg.startMs}-${idx}`}
                                  className="absolute top-1 h-3 transition-opacity group-hover:opacity-85 sm:top-1.5"
                                  style={{
                                    left: pct(seg.startMs),
                                    width: `max(${segs.length === 1 ? '4px' : '2px'}, calc(${pct(seg.endMs)} - ${pct(seg.startMs)}))`,
                                    background: `var(--cat-${seg.category})`,
                                  }}
                                />
                              ))}
                              {/* Dashed trailing tail for unrecorded Era 1 removal time */}
                              {!span.endKnown && (
                                <span
                                  className="absolute top-[9px] h-0 border-t border-dashed sm:top-[11px]"
                                  style={{
                                    left: pct(e),
                                    width: `calc(${pct(e + AFTER_DAYS * DAY_MS)} - ${pct(e)})`,
                                    borderColor: `var(--cat-${lane.key})`,
                                  }}
                                />
                              )}
                              {/* White edit notches inside the bar */}
                              {alert.versions.slice(0, -1).map((v) => (
                                <span
                                  key={v.id}
                                  className="absolute top-1 h-3 w-[1.5px] bg-surface sm:top-1.5"
                                  style={{ left: pct(new Date(v.seenAt).getTime()) }}
                                />
                              ))}
                            </span>
                          )
                        })}
                      </Link>
                    </li>
                  )
                })}
              </ul>
            </section>
          ))}
        </>
      )}

      <figcaption className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-rule pt-3 font-mono text-[0.7rem] text-ink-muted">
        <span>Bar color tracks category changes · Notches: edits</span>
        <span>Dashed end: removal time unrecorded · Dashed start: live before Jan 2</span>
      </figcaption>
    </figure>
  )
}

function firstStart(l: Lane): string {
  return l.items.reduce((min, it) => (it.span.start < min ? it.span.start : min), l.items[0].span.start)
}
