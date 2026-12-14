import Link from 'next/link'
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
 * The last twelve months of a park's alerts. Alerts that share the start of
 * their title (a status board NPS re-posts) share a lane. A solid bar runs
 * from first capture to the last recorded change, or to now while posted;
 * ticks inside the bar are edits.
 */
export default function ParkTimeline({ records, parkCode, now }: { records: AlertRecord[]; parkCode: string; now: string }) {
  const end = new Date(now).getTime()
  const start = end - 365 * DAY_MS
  const pct = (t: number) => (((Math.min(Math.max(t, start), end) - start) / (end - start)) * 100).toFixed(3) + '%'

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
  const groups = [...CATEGORY_ORDER, 'other' as const].map((key) => ({ key, lanes: all.filter((l) => l.key === key) })).filter((g) => g.lanes.length > 0)

  if (groups.length === 0) return <p className="border border-rule bg-surface px-5 py-6 text-ink-muted">None in the last 12 months.</p>

  return (
    <figure className="border border-rule bg-surface p-4 sm:p-5">
      <div aria-hidden="true" className="ml-[34%] h-6 border-b border-rule-strong">
        <div className="relative h-full">
          {months.map((mo, i) =>
            i % 2 === 0 ? (
              <span key={mo.at} className="absolute top-0 -translate-x-1/2 whitespace-nowrap text-xs text-ink-muted tabular" style={{ left: pct(mo.at) }}>
                {mo.label}
              </span>
            ) : null
          )}
        </div>
      </div>

      {groups.map((g) => (
        <section key={g.key} aria-label={GROUP_LABEL[g.key]}>
          <h3 className="mt-4 mb-1.5 text-sm">
            <CategoryBadge category={g.key === 'info' ? 'Information' : g.key === 'closure' ? 'Park Closure' : g.key} />
          </h3>
          <ul>
            {g.lanes.map((lane) => {
              const versions = lane.items.reduce((n, it) => n + it.alert.versions.length, 0)
              const desc = `${lane.stem}: ${lane.items.length} alert${lane.items.length === 1 ? '' : 's'}, ${versions} version${versions === 1 ? '' : 's'}, first seen ${formatInstantDay(firstStart(lane))}.`
              const href = alertPath(parkCode, lane.latest.npsAlertId)
              return (
                <li key={lane.stem} className="group flex items-center border-b border-rule/60 text-sm transition-colors last:border-b-0 hover:bg-paper-raised/45">
                  <Link href={href} className="w-[34%] shrink-0 truncate py-1.5 pr-3 no-underline group-hover:underline" title={lane.latest.current.title}>
                    {lane.stem}
                  </Link>
                  <Link href={href} className="relative block h-6 flex-1 no-underline" title={desc} aria-label={desc}>
                    {months.map((mo) => (
                      <span key={mo.at} aria-hidden="true" className="absolute top-0 h-full w-px bg-rule/50" style={{ left: pct(mo.at) }} />
                    ))}
                    {lane.items.map(({ alert, span }) => {
                      const s = new Date(span.start).getTime()
                      const e = new Date(span.end).getTime()
                      return (
                        <span key={alert.npsAlertId} aria-hidden="true">
                          <span
                            className="absolute top-1.5 h-3 transition-opacity group-hover:opacity-80"
                            style={{ left: pct(s), width: `max(3px, calc(${pct(e)} - ${pct(s)}))`, background: `var(--cat-${g.key})` }}
                          />
                          {!span.endKnown && (
                            <span
                              className="absolute top-[11px] h-px"
                              style={{ left: pct(e), width: `calc(${pct(e + AFTER_DAYS * DAY_MS)} - ${pct(e)})`, background: `var(--cat-${g.key})` }}
                            />
                          )}
                          {alert.versions.slice(0, -1).map((v) => (
                            <span key={v.id} className="absolute top-1.5 h-3 w-px bg-surface" style={{ left: pct(new Date(v.seenAt).getTime()) }} />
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
      <figcaption className="mt-4 border-t border-rule pt-3 text-sm text-ink-muted">
        One row per subject; alerts that NPS re-posted under the same title share a row. Gaps in a bar are edits. A thin line
        after a bar means the alert was taken down at an unknown time after its last change.
      </figcaption>
    </figure>
  )
}

function firstStart(l: Lane): string {
  return l.items.reduce((min, it) => (it.span.start < min ? it.span.start : min), l.items[0].span.start)
}
