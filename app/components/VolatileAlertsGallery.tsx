'use client'

import Link from 'next/link'
import { useMemo } from 'react'
import type { VolatileAlertItem } from '@/lib/data-science'
import { alertPath, parkPath } from '@/lib/paths'
import { formatInstantDay } from '@/lib/time'

const KEY_CATS = [
  ['closure', 'Closure'],
  ['danger', 'Danger'],
  ['caution', 'Caution'],
  ['info', 'Info'],
] as const

/**
 * Shared-axis edit history for the most frequently revised park alerts
 * ("status boards"). Tick height shows edit size; color shows the category at
 * each revision; dots mark category shifts.
 */
export default function VolatileAlertsGallery({
  items,
  startIso,
  endIso,
}: {
  items: VolatileAlertItem[]
  startIso: string
  endIso: string
}) {
  const t0 = Date.parse(startIso)
  const t1 = Math.max(t0 + 86_400_000, Date.parse(endIso))
  const span = t1 - t0
  const pct = (atMs: number) => `${Math.min(100, Math.max(0, ((atMs - t0) / span) * 100)).toFixed(2)}%`

  const monthTicks = useMemo(() => {
    const out: { ms: number; label: string }[] = []
    const d = new Date(t0)
    d.setUTCDate(1)
    d.setUTCHours(12, 0, 0, 0)
    if (d.getTime() < t0) d.setUTCMonth(d.getUTCMonth() + 1)
    while (d.getTime() < t1) {
      if (d.getUTCMonth() % 2 === 0) {
        const f = (d.getTime() - t0) / span
        if (f > 0.03 && f < 0.94) {
          out.push({ ms: d.getTime(), label: d.toLocaleDateString('en-US', { month: 'short', timeZone: 'UTC' }) })
        }
      }
      d.setUTCMonth(d.getUTCMonth() + 1)
    }
    return out
  }, [t0, t1, span])

  if (items.length === 0) {
    return (
      <div className="border border-rule bg-surface p-5 text-sm text-ink-muted">
        No multi-version alerts recorded yet.
      </div>
    )
  }

  const maxDelta = Math.max(10, ...items.flatMap((x) => x.ticks.map((t) => t.wordDelta)))
  const maxLog = Math.log2(1 + maxDelta)

  const tickHeight = (wordDelta: number, isFirst: boolean) => {
    if (isFirst && wordDelta === 0) return 10
    return Math.round(6 + (Math.log2(1 + wordDelta) / maxLog) * 16)
  }

  return (
    <div className="border border-rule bg-surface p-4 sm:p-5">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2 font-mono text-[0.7rem] text-ink-muted">
        <span>Each bar is one wording edit · taller = more words changed</span>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          {KEY_CATS.map(([k, label]) => (
            <span key={k} className="inline-flex items-center gap-1">
              <span className="h-2 w-2 shrink-0" style={{ background: `var(--cat-${k})` }} aria-hidden="true" />
              {label}
            </span>
          ))}
          <span className="inline-flex items-center gap-1">
            <span className="h-1.5 w-1.5 rounded-full" style={{ background: 'var(--viz-up)' }} aria-hidden="true" />
            category changed
          </span>
        </div>
      </div>

      {/* Shared timeline header */}
      <div aria-hidden="true" className="hidden h-5 border-b border-rule-strong sm:ml-[calc(36%+1rem)] sm:block">
        <div className="relative h-full font-mono text-[0.65rem] text-ink-muted">
          {monthTicks.map((m) => (
            <span key={m.ms} className="absolute top-0 -translate-x-1/2" style={{ left: pct(m.ms) }}>
              {m.label}
            </span>
          ))}
          <span className="absolute right-0 top-0">Now</span>
        </div>
      </div>

      <ul className="divide-y divide-rule">
        {items.map((item) => (
          <li key={item.parkCode + item.npsAlertId} className="py-2.5">
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:gap-4">
              <div className="min-w-0 sm:w-[36%] sm:shrink-0">
                <Link
                  href={alertPath(item.parkCode, item.npsAlertId, item.title)}
                  className="block truncate text-sm font-medium no-underline hover:underline"
                  title={item.title}
                >
                  {item.title}
                </Link>
                <p className="mt-0.5 flex flex-wrap items-center gap-x-1.5 font-mono text-[0.7rem] text-ink-muted tabular">
                  <Link href={parkPath(item.parkCode)} className="font-sans text-ink-muted no-underline hover:text-ink hover:underline">
                    {item.parkName}
                  </Link>
                  <span aria-hidden="true">·</span>
                  <span>{item.versionCount} versions</span>
                  {item.categoryChanges > 0 && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span style={{ color: 'var(--viz-up)' }}>
                        {item.categoryChanges} {item.categoryChanges === 1 ? 'shift' : 'shifts'}
                      </span>
                    </>
                  )}
                </p>
              </div>

              <Link
                href={alertPath(item.parkCode, item.npsAlertId, item.title)}
                aria-label={`${item.title}: ${item.versionCount} ${item.versionCount === 1 ? 'version' : 'versions'}, ${item.categoryChanges} category ${item.categoryChanges === 1 ? 'shift' : 'shifts'}.`}
                className="relative block h-7 w-full border-b border-rule sm:flex-1"
              >
                {monthTicks.map((m) => (
                  <span
                    key={m.ms}
                    aria-hidden="true"
                    className="hidden sm:block absolute bottom-0 top-0 w-px bg-rule/45"
                    style={{ left: pct(m.ms) }}
                  />
                ))}
                {item.ticks.map((t) => {
                  const h = tickHeight(t.wordDelta, t.n === 1)
                  return (
                    <span
                      key={t.n}
                      style={{ left: pct(Date.parse(t.at)) }}
                      title={`v${t.n} (${formatInstantDay(t.at)}) — ${t.wordDelta} words changed${t.catChanged ? ' · category shifted' : ''}`}
                      className="absolute bottom-0 flex -translate-x-1/2 flex-col items-center justify-end"
                    >
                      {t.catChanged && (
                        <span
                          className="mb-0.5 block h-1.5 w-1.5 rounded-full"
                          style={{ background: 'var(--viz-up)' }}
                          aria-hidden="true"
                        />
                      )}
                      <span
                        className="block w-[2px]"
                        style={{ height: `${h}px`, background: `var(--cat-${t.category})` }}
                        aria-hidden="true"
                      />
                    </span>
                  )
                })}
              </Link>
            </div>
          </li>
        ))}
      </ul>
    </div>
  )
}
