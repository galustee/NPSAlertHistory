import Link from 'next/link'
import type { AlertRecord } from '@/lib/alert-history'
import { CATEGORY_ORDER, categoryKey, categoryStyle, type CategoryKey } from '@/lib/categories'
import { alertPath } from '@/lib/paths'
import { formatInstantDay } from '@/lib/time'
import { alertSpan } from '@/lib/timeline'

const DAY_MS = 86_400_000
/** How far the faded tail reaches past the last evidence of an era 1 alert. */
const TAIL_DAYS = 21

const GROUP_LABEL: Record<CategoryKey, string> = {
  closure: 'Closures',
  danger: 'Danger',
  caution: 'Caution',
  info: 'Information',
  other: 'Other',
}

/**
 * The last twelve months of a park's alerts, one bar per alert from first seen
 * to taken down (or now), grouped by category. Server-rendered HTML; each bar
 * links to its alert page.
 */
export default function ParkTimeline({ records, parkCode, now }: { records: AlertRecord[]; parkCode: string; now: string }) {
  const end = new Date(now).getTime()
  const start = end - 365 * DAY_MS
  const pct = (t: number) => `${(((Math.min(Math.max(t, start), end) - start) / (end - start)) * 100).toFixed(3)}%`

  const months: { label: string; at: number }[] = []
  const m = new Date(start)
  m.setUTCDate(1)
  m.setUTCMonth(m.getUTCMonth() + 1)
  while (m.getTime() < end) {
    months.push({
      at: m.getTime(),
      label: m.toLocaleDateString('en-US', { month: 'short', timeZone: 'UTC' }) + (m.getUTCMonth() === 0 ? ` ${m.getUTCFullYear()}` : ''),
    })
    m.setUTCMonth(m.getUTCMonth() + 1)
  }

  const rows = records
    .map((alert) => ({ alert, span: alertSpan(alert, now) }))
    .filter(({ span }) => {
      const tailEnd = new Date(span.end).getTime() + (span.endKnown ? 0 : TAIL_DAYS * DAY_MS)
      return tailEnd >= start
    })
    .sort((a, b) => a.span.start.localeCompare(b.span.start))

  const groups = [...CATEGORY_ORDER, 'other' as const]
    .map((key) => ({ key, rows: rows.filter((r) => categoryKey(r.alert.current.category) === key) }))
    .filter((g) => g.rows.length > 0)

  if (groups.length === 0) return <p className="py-4 text-ink-muted">None.</p>

  return (
    <figure>
      <div className="relative">
        <div aria-hidden="true" className="ml-[38%] h-6 border-b border-rule-strong sm:ml-[30%]">
          <div className="relative h-full">
            {months.map((mo) => (
              <span key={mo.at} className="absolute top-0 -translate-x-1/2 text-xs text-ink-muted tabular" style={{ left: pct(mo.at) }}>
                {mo.label}
              </span>
            ))}
          </div>
        </div>

        {groups.map((g) => (
          <section key={g.key} aria-label={GROUP_LABEL[g.key]}>
            <h3 className="mt-3 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide" style={{ color: `var(--cat-${g.key})` }}>
              <span aria-hidden="true">{categoryStyle(g.key === 'info' ? 'Information' : g.key === 'closure' ? 'Park Closure' : g.key).glyph}</span>
              {GROUP_LABEL[g.key]} <span className="font-normal text-ink-muted tabular">({g.rows.length})</span>
            </h3>
            <ul>
              {g.rows.map(({ alert, span }) => {
                const s = new Date(span.start).getTime()
                const e = new Date(span.end).getTime()
                const tail = span.endKnown ? 0 : TAIL_DAYS * DAY_MS
                const desc = `${alert.current.title}. First seen ${formatInstantDay(span.start)}${span.startCensored ? ' (already posted when Landlog began)' : ''}. ${
                  span.ongoing
                    ? 'Still posted.'
                    : span.endKnown
                      ? `Taken down by ${formatInstantDay(span.end)}.`
                      : `Last seen changing ${formatInstantDay(span.end)}; taken down some time after.`
                } ${alert.versions.length} version${alert.versions.length === 1 ? '' : 's'}.`
                return (
                  <li key={alert.npsAlertId} className="group flex items-center border-b border-rule/60 py-[3px] text-sm">
                    <Link
                      href={alertPath(parkCode, alert.npsAlertId)}
                      className="w-[38%] shrink-0 truncate pr-3 no-underline hover:underline sm:w-[30%]"
                      title={alert.current.title}
                    >
                      {alert.current.title}
                    </Link>
                    <Link href={alertPath(parkCode, alert.npsAlertId)} className="relative block h-3.5 flex-1" title={desc} aria-label={desc}>
                      {months.map((mo) => (
                        <span key={mo.at} aria-hidden="true" className="absolute top-0 h-full w-px bg-rule/70" style={{ left: pct(mo.at) }} />
                      ))}
                      <span
                        aria-hidden="true"
                        className="absolute top-0 h-full rounded-[2px] group-hover:opacity-80"
                        style={{
                          left: pct(s),
                          width: `max(3px, calc(${pct(e)} - ${pct(s)}))`,
                          background: `var(--cat-${g.key})`,
                        }}
                      />
                      {tail > 0 && (
                        <span
                          aria-hidden="true"
                          className="absolute top-0 h-full"
                          style={{
                            left: pct(e),
                            width: `calc(${pct(e + tail)} - ${pct(e)})`,
                            background: `linear-gradient(to right, var(--cat-${g.key}), transparent)`,
                            opacity: 0.45,
                          }}
                        />
                      )}
                      {span.startCensored && s <= start + 14 * DAY_MS && (
                        <span aria-hidden="true" className="absolute -left-2 top-1/2 -translate-y-1/2 text-[10px] leading-none" style={{ color: `var(--cat-${g.key})` }}>
                          ◂
                        </span>
                      )}
                    </Link>
                  </li>
                )
              })}
            </ul>
          </section>
        ))}
      </div>
      <figcaption className="mt-3 max-w-3xl text-xs text-ink-muted">
        Faded end: taken down at an unknown time after its last recorded change. ◂ Already posted when the record
        began, January 3, 2026.
      </figcaption>
    </figure>
  )
}
