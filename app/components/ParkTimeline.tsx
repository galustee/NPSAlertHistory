'use client'

import Link from 'next/link'
import { useMemo, useState } from 'react'
import type { AlertRecord } from '@/lib/alert-history'
import { CATEGORY_ORDER, categoryKey, type CategoryKey } from '@/lib/categories'
import CategoryBadge from '@/app/components/CategoryBadge'
import { titleStem } from '@/lib/insights'
import { alertPath } from '@/lib/paths'
import { formatInstantDay } from '@/lib/time'
import { alertSpan, type Span } from '@/lib/timeline'

const DAY_MS = 86_400_000
/** Length of the thin line after an alert whose removal time is unknown. */
const AFTER_DAYS = 14

const GROUP_LABEL: Record<CategoryKey, string> = {
  closure: 'Closures',
  danger: 'Danger',
  caution: 'Caution',
  info: 'Information',
  other: 'Other',
}

interface Lane {
  stem: string
  key: CategoryKey
  /** Newest alert in the lane, for the link. */
  latest: AlertRecord
  items: { alert: AlertRecord; span: Span }[]
}

/**
 * Responsive alert timeline for a park (works on both mobile and desktop).
 * Offers a 90-day / 12-month window switcher, a Today hairline, high-contrast
 * edit ticks, and a hover/tap inspector strip.
 */
export default function ParkTimeline({ records, parkCode, now }: { records: AlertRecord[]; parkCode: string; now: string }) {
  const [rangeDays, setRangeDays] = useState<90 | 365>(365)
  const [inspectedStem, setInspectedStem] = useState<string | null>(null)

  const end = useMemo(() => new Date(now).getTime(), [now])
  const start = end - rangeDays * DAY_MS
  const pct = (t: number) => (((Math.min(Math.max(t, start), end) - start) / (end - start)) * 100).toFixed(3) + '%'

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
      // 90-day view: tick roughly every 3 weeks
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

  const { groups, allLanes } = useMemo(() => {
    const lanes = new Map<string, Lane>()
    for (const alert of records) {
      const span = alertSpan(alert, now)
      const shownEnd = new Date(span.end).getTime() + (span.endKnown ? 0 : AFTER_DAYS * DAY_MS)
      if (shownEnd < start) continue
      const stem = titleStem(alert.current.title)
      const lane = lanes.get(stem.toLowerCase()) ?? { stem, key: categoryKey(alert.current.category), latest: alert, items: [] }
      lane.items.push({ alert, span })
      if (alert.current.seenAt > lane.latest.current.seenAt) {
        lane.latest = alert
        lane.key = categoryKey(alert.current.category)
      }
      lanes.set(stem.toLowerCase(), lane)
    }
    const all = [...lanes.values()].sort((a, b) => firstStart(a).localeCompare(firstStart(b)))
    const grouped = [...CATEGORY_ORDER, 'other' as const]
      .map((key) => ({ key, lanes: all.filter((l) => l.key === key) }))
      .filter((g) => g.lanes.length > 0)
    return { groups: grouped, allLanes: all }
  }, [records, now, start])

  const inspected = useMemo(
    () => (inspectedStem ? allLanes.find((l) => l.stem === inspectedStem) ?? null : null),
    [allLanes, inspectedStem]
  )

  return (
    <figure className="border border-rule bg-surface p-4 sm:p-5" onMouseLeave={() => setInspectedStem(null)}>
      {/* Top toolbar: range switcher + live inspector */}
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="min-h-6 flex-1 text-xs tabular" aria-live="polite">
          {inspected ? (
            <span className="flex flex-wrap items-center gap-x-2 text-ink">
              <strong className="font-semibold">{inspected.stem}</strong>
              <span className="text-ink-muted">
                {inspected.items.reduce((n, it) => n + it.alert.versions.length, 0)} versions · first seen{' '}
                {formatInstantDay(firstStart(inspected))}
                {inspected.latest.isActive ? ' · posted now' : ''}
              </span>
              <Link href={alertPath(parkCode, inspected.latest.npsAlertId)} className="font-semibold no-underline hover:underline">
                Open alert →
              </Link>
            </span>
          ) : (
            <span className="text-ink-muted">
              Hover or tap any row to inspect dates and version count.
            </span>
          )}
        </div>

        <div role="group" aria-label="Timeline window" className="inline-flex shrink-0 border border-rule bg-paper text-xs">
          {([
            [90, '90 days'],
            [365, '12 months'],
          ] as const).map(([days, label], idx) => (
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

      {groups.length === 0 ? (
        <p className="py-6 text-sm text-ink-muted">None in the last {rangeDays === 90 ? '90 days' : '12 months'}.</p>
      ) : (
        <>
          {/* Time axis header */}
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
            <section key={g.key} aria-label={GROUP_LABEL[g.key]}>
              <h3 className="mb-1.5 mt-4 text-sm">
                <CategoryBadge category={g.key === 'info' ? 'Information' : g.key === 'closure' ? 'Park Closure' : g.key} />
              </h3>
              <ul>
                {g.lanes.map((lane) => {
                  const versions = lane.items.reduce((n, it) => n + it.alert.versions.length, 0)
                  const desc = `${lane.stem}: ${lane.items.length} alert${lane.items.length === 1 ? '' : 's'}, ${versions} version${versions === 1 ? '' : 's'}, first seen ${formatInstantDay(firstStart(lane))}.`
                  const href = alertPath(parkCode, lane.latest.npsAlertId)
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
                        <span className="shrink-0 text-[0.7rem] text-ink-muted tabular sm:hidden">
                          {versions > 1 ? `${versions}v` : '1v'}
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
                        {/* Crisp brass Today vertical line */}
                        <span aria-hidden="true" className="absolute right-0 top-0 h-full w-[1.5px] bg-band-accent/70" />
                        {lane.items.map(({ alert, span }) => {
                          const s = new Date(span.start).getTime()
                          const e = new Date(span.end).getTime()
                          return (
                            <span key={alert.npsAlertId} aria-hidden="true">
                              <span
                                className="absolute top-1 h-3 transition-opacity group-hover:opacity-85 sm:top-1.5"
                                style={{ left: pct(s), width: `max(4px, calc(${pct(e)} - ${pct(s)}))`, background: `var(--cat-${g.key})` }}
                              />
                              {!span.endKnown && (
                                <span
                                  className="absolute top-[9px] h-px sm:top-[11px]"
                                  style={{ left: pct(e), width: `calc(${pct(e + AFTER_DAYS * DAY_MS)} - ${pct(e)})`, background: `var(--cat-${g.key})` }}
                                />
                              )}
                              {alert.versions.slice(0, -1).map((v) => (
                                <span
                                  key={v.id}
                                  className="absolute top-1 h-3 w-[2px] bg-surface sm:top-1.5"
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

      <figcaption className="mt-4 border-t border-rule pt-3 text-xs text-ink-muted">
        One row per subject; alerts that NPS re-posted under the same title share a row. White notches inside a bar are edits; a thin trailing line means removal time was not recorded.
      </figcaption>
    </figure>
  )
}

function firstStart(l: Lane): string {
  return l.items.reduce((min, it) => (it.span.start < min ? it.span.start : min), l.items[0].span.start)
}
