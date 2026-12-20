'use client'

import Link from 'next/link'
import type { VolatileAlertItem } from '@/lib/data-science'
import { alertPath, parkPath } from '@/lib/paths'
import { formatInstantDay } from '@/lib/time'

/**
 * Small-multiples seismograph gallery showing the most-edited NPS alerts
 * ("status boards") on one shared timeline axis. Tick height encodes edit size
 * and tick color encodes category at each revision.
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
  if (items.length === 0) {
    return (
      <div className="border border-rule bg-surface p-5 text-sm text-ink-muted">
        No multi-version alerts recorded yet.
      </div>
    )
  }

  const t0 = Date.parse(startIso)
  const t1 = Math.max(t0 + 86_400_000, Date.parse(endIso))
  const span = t1 - t0
  const pct = (at: string) => `${Math.min(100, Math.max(0, ((Date.parse(at) - t0) / span) * 100)).toFixed(2)}%`
  const maxDelta = Math.max(10, ...items.flatMap((x) => x.ticks.map((t) => t.wordDelta)))
  const maxLog = Math.log2(1 + maxDelta)

  const tickHeight = (wordDelta: number, isFirst: boolean) => {
    if (isFirst && wordDelta === 0) return 10
    return Math.round(6 + (Math.log2(1 + wordDelta) / maxLog) * 16)
  }

  return (
    <div className="border border-rule bg-surface p-4 sm:p-5">
      <div className="mb-2 flex items-baseline justify-between gap-2 font-mono text-[0.68rem] text-ink-muted">
        <span>Shared timeline · {formatInstantDay(startIso)} → {formatInstantDay(endIso)}</span>
        <span className="hidden sm:inline">Tick height = word delta · Dot = category shift</span>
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
                <p className="mt-0.5 flex flex-wrap items-center gap-x-1.5 font-mono text-[0.68rem] text-ink-muted tabular">
                  <Link href={parkPath(item.parkCode)} className="font-sans text-ink-muted no-underline hover:text-ink hover:underline">
                    {item.parkName}
                  </Link>
                  <span aria-hidden="true">·</span>
                  <span>{item.versionCount}v</span>
                  {item.categoryChanges > 0 && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span style={{ color: 'var(--viz-up)' }}>
                        {item.categoryChanges} shift{item.categoryChanges === 1 ? '' : 's'}
                      </span>
                    </>
                  )}
                </p>
              </div>

              <Link
                href={alertPath(item.parkCode, item.npsAlertId, item.title)}
                aria-label={`${item.title}: ${item.versionCount} versions, ${item.categoryChanges} category shifts.`}
                className="relative block h-7 w-full border-b border-rule sm:flex-1"
              >
                {item.ticks.map((t) => {
                  const h = tickHeight(t.wordDelta, t.n === 1)
                  return (
                    <span
                      key={t.n}
                      style={{ left: pct(t.at) }}
                      title={`v${t.n} (${formatInstantDay(t.at)}) — ${t.wordDelta} words changed`}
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
