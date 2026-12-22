'use client'

import Link from 'next/link'
import { useState } from 'react'
import { formatShortDay } from '@/lib/time'
import type { BusyDay, PostedWeek } from '@/lib/trends'

const STACK = ['closure', 'danger', 'caution', 'info'] as const
/** How many weeks a peak's label reaches across. */
const LABEL_SPAN = 8
const LABEL = { closure: 'closure', danger: 'danger', caution: 'caution', info: 'info' }
const day = (key: string) => formatShortDay(key + 'T17:00:00Z')

function gridSteps(max: number): number[] {
  const step = [5, 10, 20, 25, 50, 100, 200, 250, 500].find((s) => max / s <= 4) ?? 1000
  return Array.from({ length: Math.floor(max / step) + 1 }, (_, i) => i * step)
}

/** New alerts per week, stacked by category. Each bar opens that week's alerts. */
export default function PostedChart({ weeks, peaks }: { weeks: PostedWeek[]; peaks: BusyDay[] }) {
  const [hover, setHover] = useState<PostedWeek | null>(null)
  const max = Math.max(1, ...weeks.map((w) => w.total))
  const total = weeks.reduce((n, w) => n + w.total, 0)
  const pct = (v: number) => `${(v / max) * 100}%`
  const columns = { gridTemplateColumns: `repeat(${weeks.length}, minmax(0, 1fr))` }

  return (
    <div>
      <div className="flex flex-wrap items-baseline justify-between gap-x-8 gap-y-1">
        <p className="min-h-6" aria-live="polite">
          {hover ? (
            <>
              <span className="font-semibold">
                {day(hover.from)}
                {hover.to !== hover.from && ` to ${day(hover.to)}`}
              </span>
              , {hover.total} new: {STACK.filter((k) => hover.counts[k] > 0).map((k) => `${hover.counts[k]} ${LABEL[k]}`).join(', ')}
            </>
          ) : (
            <span className="text-ink-muted">{total.toLocaleString('en-US')} new alerts since January 2, by week</span>
          )}
        </p>
        <ul className="flex flex-wrap gap-x-4 text-sm">
          {STACK.map((k) => (
            <li key={k} className="inline-flex items-center gap-1.5 capitalize">
              <span aria-hidden="true" className="h-2.5 w-2.5 rounded-full" style={{ background: `var(--cat-${k})` }} />
              {LABEL[k]}
            </li>
          ))}
        </ul>
      </div>

      <div className="mt-8 grid grid-cols-[2.25rem_1fr]">
        <div className="relative h-72 text-sm text-ink-muted" aria-hidden="true">
          {gridSteps(max).map((v) => (
            <span key={v} className="absolute right-3 translate-y-1/2 leading-none" style={{ bottom: pct(v) }}>
              {v}
            </span>
          ))}
        </div>
        <div className="relative h-72">
          {gridSteps(max).map((v) => (
            <span key={v} aria-hidden="true" className={`absolute inset-x-0 border-t ${v === 0 ? 'border-rule-strong' : 'border-rule'}`} style={{ bottom: pct(v) }} />
          ))}
          <ol className="absolute inset-0 grid" style={columns} onMouseLeave={() => setHover(null)}>
            {weeks.map((w) => (
              <li key={w.from} className="min-w-0">
                <Link
                  href={`/changes?from=${w.from}&to=${w.to}`}
                  aria-label={`${day(w.from)} to ${day(w.to)}: ${w.total} new alerts`}
                  onMouseEnter={() => setHover(w)}
                  onFocus={() => setHover(w)}
                  onBlur={() => setHover(null)}
                  className={`flex h-full flex-col justify-end px-px sm:px-0.5 ${hover && hover !== w ? 'opacity-60' : ''}`}
                >
                  {STACK.map((k) => (
                    <span key={k} className="block" style={{ height: pct(w.counts[k]), background: `var(--cat-${k})` }} />
                  ))}
                </Link>
              </li>
            ))}
          </ol>
          {peaks.map((p) => {
            const i = weeks.findIndex((w) => p.day >= w.from && p.day <= w.to)
            const right = i > weeks.length * 0.75
            const under = weeks.slice(right ? i - LABEL_SPAN : i, right ? i + 1 : i + LABEL_SPAN + 1)
            // Only where nothing taller is in the way.
            if (i < 0 || under.some((w) => w.total > weeks[i].total)) return null
            return (
              <p
                key={p.day}
                className="pointer-events-none absolute hidden whitespace-nowrap text-sm leading-none lg:block"
                style={{
                  bottom: `calc(${pct(weeks[i].total)} + 0.4rem)`,
                  ...(right ? { right: `${100 - ((i + 1) / weeks.length) * 100}%` } : { left: `${(i / weeks.length) * 100}%` }),
                }}
              >
                <span className="font-semibold">{day(p.day)}</span>
                <span className="text-ink-muted">
                  : {p.alerts} alerts from {p.parks} parks
                </span>
              </p>
            )
          })}
        </div>
        <div />
        <div className="relative mt-1.5 h-5 text-sm text-ink-muted" aria-hidden="true">
          {weeks.map((w, i) => {
            const month = w.to.slice(0, 7)
            if (i > 0 && weeks[i - 1].to.slice(0, 7) === month) return null
            const name = new Date(w.to + 'T12:00:00Z').toLocaleDateString('en-US', { month: 'short', timeZone: 'UTC' })
            return (
              <span key={w.from} className="absolute" style={{ left: `${(i / weeks.length) * 100}%` }}>
                <span className="sm:hidden">{name.slice(0, 1)}</span>
                <span className="hidden sm:inline">{name}</span>
              </span>
            )
          })}
        </div>
      </div>
      <p className="mt-3 text-sm text-ink-muted">Until January 9, Landlog collected only part of the NPS feed.</p>
    </div>
  )
}
