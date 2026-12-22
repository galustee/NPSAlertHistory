import Link from 'next/link'
import CauseMark from '@/app/components/CauseMark'
import type { AlertRecord } from '@/lib/alert-history'
import { causeOf } from '@/lib/causes'
import { alertPath } from '@/lib/paths'
import { dayKey } from '@/lib/time'
import { alertSpan, monthsBetween, RECORD_START_DAY } from '@/lib/timeline'

const SHOWN = 40
const DAY_MS = 86_400_000

const at = (day: string) => Date.parse(day + 'T00:00:00Z') / DAY_MS
const short = (day: string) =>
  new Date(day + 'T12:00:00Z').toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' })

interface Row {
  id: string
  href: string
  title: string
  cause: ReturnType<typeof causeOf>
  left: number
  width: number
  /** Up before the record began, so the real start is earlier than drawn. */
  openStart: boolean
  /** Taken down some time after the bar stops. */
  openEnd: boolean
  dates: string
}

function rowsFor(records: AlertRecord[], parkCode: string, now: string): { rows: Row[]; first: string; today: string } {
  const today = dayKey(now)
  const t0 = at(RECORD_START_DAY)
  const span = Math.max(1, at(today) + 1 - t0)
  const pct = (d: string) => ((Math.max(at(d), t0) - t0) / span) * 100
  const rows = [...records]
    .sort((a, b) => b.firstSeenAt.localeCompare(a.firstSeenAt))
    .map((a) => {
      const s = alertSpan(a, now)
      const from = dayKey(s.start)
      const to = dayKey(s.end)
      const left = pct(from)
      const oldest = a.versions[a.versions.length - 1]
      const start = s.startCensored ? 'Up before Jan 2' : short(from)
      const dates = s.ongoing
        ? `${start}, still posted`
        : from === to && !s.startCensored
          ? start
          : `${start} to ${s.endKnown ? '' : 'at least '}${short(to)}`
      return {
        id: a.npsAlertId,
        href: alertPath(parkCode, a.npsAlertId, a.current.title),
        title: a.current.title,
        cause: causeOf(oldest.title, oldest.description),
        left,
        width: ((at(to) + 1 - Math.max(at(from), t0)) / span) * 100,
        openStart: s.startCensored,
        openEnd: !s.endKnown,
        dates,
      }
    })
  return { rows, first: RECORD_START_DAY, today }
}

const GRID = 'sm:grid sm:grid-cols-[minmax(0,19rem)_minmax(0,1fr)] sm:gap-x-6 lg:grid-cols-[minmax(0,28rem)_minmax(0,1fr)]'

/** Every alert the park has had since the record began, each drawn for as long as it was seen posted. */
export default function ParkYear({ records, parkCode, now }: { records: AlertRecord[]; parkCode: string; now: string }) {
  const { rows, first, today } = rowsFor(records, parkCode, now)
  const total = at(today) + 1 - at(first)
  const months = monthsBetween(first.slice(0, 7), today.slice(0, 7)).map((m) => ({
    key: m,
    left: (Math.max(0, at(m + '-01') - at(first)) / total) * 100,
    label: new Date(m + '-15T12:00:00Z').toLocaleDateString('en-US', { month: 'short', timeZone: 'UTC' }),
  }))
  const lines = months.slice(1).map((m) => m.left)

  return (
    <div>
      <div aria-hidden="true" className={`hidden text-xs ${GRID}`}>
        <span />
        <div className="relative h-6">
          {months.map((m, i) =>
            m.left > 96 ? null : (
              <span key={m.key} className={`absolute ${i % 2 === 1 ? 'hidden md:inline' : ''}`} style={{ left: `${m.left}%` }}>
                {m.label}
              </span>
            )
          )}
        </div>
      </div>
      <Rows rows={rows.slice(0, SHOWN)} lines={lines} />
      {rows.length > SHOWN && (
        <details>
          <summary className="py-3 font-bold">{rows.length - SHOWN} earlier alerts</summary>
          <Rows rows={rows.slice(SHOWN)} lines={lines} />
        </details>
      )}
    </div>
  )
}

function Rows({ rows, lines }: { rows: Row[]; lines: number[] }) {
  return (
    <ul className="text-sm">
      {rows.map((r) => (
        <li key={r.id} className={`group relative py-1.5 hover:bg-paper-raised sm:py-0 ${GRID}`}>
          <Link href={r.href} className="block leading-snug no-underline group-hover:underline sm:truncate sm:py-[5px]" title={r.title}>
            <CauseMark cause={r.cause} className="mr-2" />
            {r.title}
          </Link>
          <div className="relative mt-1 h-3 sm:mt-0 sm:h-auto" title={r.dates}>
            <span className="sr-only">{r.dates}</span>
            {lines.map((l) => (
              <span key={l} aria-hidden="true" className="absolute inset-y-0 hidden w-px bg-black/10 sm:block" style={{ left: `${l}%` }} />
            ))}
            <span
              aria-hidden="true"
              className="absolute top-1/2 flex h-2 -translate-y-1/2"
              style={{ left: `${r.left}%`, width: `max(5px, ${r.width}%)` }}
            >
              <span className="h-full flex-1" style={{ background: `var(--cause-${r.cause})` }} />
              {r.openEnd && (
                <span
                  className="absolute left-full top-0 h-full w-4"
                  style={{
                    background: `repeating-linear-gradient(90deg, transparent 0 2px, var(--cause-${r.cause}) 2px 4px)`,
                  }}
                />
              )}
            </span>
          </div>
        </li>
      ))}
    </ul>
  )
}
