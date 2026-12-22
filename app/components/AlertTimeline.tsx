'use client'

import Link from 'next/link'
import { useMemo, useState } from 'react'
import { CATEGORY_ORDER, type CategoryKey } from '@/lib/categories'
import { alertPath } from '@/lib/paths'
import { formatShortDay } from '@/lib/time'
import { RECORD_START_DAY } from '@/lib/timeline'
import { timelineRows, type TimelineAlert, type TimelineRow } from '@/lib/timeline-rows'

const DAY_MS = 86_400_000
const noon = (day: string) => Date.parse(day + 'T17:00:00Z')
const day = (key: string) => formatShortDay(key + 'T17:00:00Z')

const LABEL: Record<CategoryKey, string> = {
  closure: 'Closure',
  danger: 'Danger',
  caution: 'Caution',
  info: 'Info',
  other: 'Other',
}

interface Scale {
  x: (ms: number) => number
  months: { at: number; label: string }[]
}

function buildScale(now: string): Scale {
  const start = Date.parse(RECORD_START_DAY + 'T00:00:00Z')
  const end = Date.parse(now)
  const x = (ms: number) => ((Math.min(Math.max(ms, start), end) - start) / (end - start)) * 100
  const months: Scale['months'] = []
  const first = new Date(start)
  const step = end - start > 430 * DAY_MS ? 3 : 1
  for (let y = first.getUTCFullYear(), m = 0; ; m += step) {
    const at = Date.UTC(y, m, 1)
    if (at >= end) break
    const label = new Date(at).toLocaleDateString('en-US', { month: 'short', timeZone: 'UTC' })
    months.push({ at, label: m > 0 && m % 12 === 0 ? `${label} ${new Date(at).getUTCFullYear()}` : label })
  }
  return { x, months }
}

/**
 * When each of a park's alerts was up, from the start of the record to today.
 * Parks that repost the same notice get one row for it, which opens to list
 * every posting.
 */
export default function AlertTimeline({
  alerts,
  parkCode,
  now,
  limit,
  expandable = false,
}: {
  alerts: TimelineAlert[]
  parkCode: string
  now: string
  limit: number
  /** Offer a button that shows the rows past `limit`. */
  expandable?: boolean
}) {
  const rows = useMemo(() => timelineRows(alerts), [alerts])
  const scale = useMemo(() => buildScale(now), [now])
  const [all, setAll] = useState(false)
  const shown = all ? rows : rows.slice(0, limit)
  const dashedEnd = shown.some((r) => r.alerts.some((a) => !a.endKnown))

  return (
    <div>
      <div className="mb-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-ink-muted sm:pl-[calc(40%+1.5rem)]" aria-hidden="true">
        {CATEGORY_ORDER.map((k) => (
          <span key={k} className="inline-flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-full" style={{ background: `var(--cat-${k})` }} />
            {LABEL[k]}
          </span>
        ))}
      </div>
      <div aria-hidden="true" className="relative ml-0 h-6 border-b border-rule-strong text-xs text-ink-muted sm:ml-[calc(40%+1.5rem)]">
        {scale.months.map((m, i) => (
          <span
            key={m.at}
            className={`absolute bottom-1 ${i % 2 === 1 ? 'hidden md:block' : ''} ${scale.x(m.at) > 96 ? '!hidden' : ''}`}
            style={{ left: `${scale.x(m.at)}%` }}
          >
            {m.label}
          </span>
        ))}
      </div>
      <ul>
        {shown.map((row) => (
          <Row key={row.alerts[0].id} row={row} scale={scale} parkCode={parkCode} />
        ))}
      </ul>
      <div className="mt-3 flex flex-wrap items-baseline justify-between gap-x-6 gap-y-2 text-sm">
        {expandable && rows.length > limit ? (
          <button type="button" onClick={() => setAll(!all)} className="btn-secondary">
            {all ? 'Show fewer' : `Show all ${rows.length}`}
          </button>
        ) : (
          <span />
        )}
        {dashedEnd && <p className="text-ink-muted">A dashed end means the day it came down wasn’t recorded.</p>}
      </div>
    </div>
  )
}

function Row({ row, scale, parkCode }: { row: TimelineRow; scale: Scale; parkCode: string }) {
  const [open, setOpen] = useState(false)
  const [newest] = row.alerts
  const posted = row.alerts.find((a) => a.ongoing)
  const many = row.alerts.length > 1
  const titleClass = 'min-w-0 truncate text-left font-medium text-ink no-underline group-hover:underline'

  return (
    <li className="border-b border-rule">
      <div className="group grid gap-x-6 py-2 text-sm hover:bg-paper-raised/50 sm:grid-cols-[calc(40%)_minmax(0,1fr)] sm:items-center sm:py-0">
        <div className="flex min-w-0 items-baseline gap-2.5 sm:py-2">
          <span
            role="img"
            aria-label={LABEL[row.category]}
            className="h-2 w-2 shrink-0 self-center rounded-full"
            style={{ background: `var(--cat-${row.category})` }}
          />
          {many ? (
            <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} title={row.title} className={`${titleClass} cursor-pointer`}>
              {row.title}
            </button>
          ) : (
            <Link href={alertPath(parkCode, newest.id, newest.title)} title={row.title} className={titleClass}>
              {row.title}
            </Link>
          )}
          {many && <span className="shrink-0 text-xs text-ink-muted">{row.alerts.length} times</span>}
          <span className="ml-auto shrink-0 text-xs text-ink-muted">
            {posted ? `since ${day(posted.start)}` : day(newest.start)}
          </span>
        </div>
        <div className="relative mt-1.5 h-4 overflow-x-clip sm:mt-0 sm:h-full sm:min-h-9" aria-hidden="true">
          {scale.months.slice(1).map((m) => (
            <span key={m.at} className="absolute inset-y-0 w-px bg-rule/60" style={{ left: `${scale.x(m.at)}%` }} />
          ))}
          {row.alerts.map((a) => (
            <Bar key={a.id} alert={a} scale={scale} parkCode={parkCode} />
          ))}
        </div>
      </div>
      {open && (
        <ul className="mb-3 ml-[1.125rem] border-l border-rule pl-4 text-sm">
          {row.alerts.map((a) => (
            <li key={a.id} className="flex items-baseline justify-between gap-4 py-1">
              <Link href={alertPath(parkCode, a.id, a.title)} className="min-w-0 no-underline hover:underline">
                {a.title}
              </Link>
              <span className="shrink-0 text-xs text-ink-muted">{day(a.start)}</span>
            </li>
          ))}
        </ul>
      )}
    </li>
  )
}

function Bar({ alert: a, scale, parkCode }: { alert: TimelineAlert; scale: Scale; parkCode: string }) {
  const left = scale.x(noon(a.start))
  const right = scale.x(noon(a.end))
  const parts = a.categories ?? [{ from: a.start, category: a.category }]
  return (
    <Link
      href={alertPath(parkCode, a.id, a.title)}
      tabIndex={-1}
      title={`${a.title}, ${day(a.start)}${a.ongoing ? ' to now' : a.endKnown && a.end !== a.start ? ` to ${day(a.end)}` : ''}`}
      className="absolute inset-y-0 min-w-2"
      style={{ left: `${left}%`, width: `${right - left}%` }}
    >
      {parts.map((p, i) => (
        <span
          key={p.from}
          className="absolute right-0 top-1/2 h-3 min-w-1 -translate-y-1/2"
          style={{
            left: i === 0 || right === left ? 0 : `${((scale.x(noon(p.from)) - left) / (right - left)) * 100}%`,
            background: `var(--cat-${p.category})`,
          }}
        />
      ))}
      {!a.endKnown && (
        <span className="absolute left-full top-1/2 w-8 border-t border-dashed" style={{ borderColor: `var(--cat-${a.category})` }} />
      )}
    </Link>
  )
}
