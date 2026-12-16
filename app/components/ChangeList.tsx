import ChangeRow from '@/app/components/ChangeRow'
import type { ChangeWithPark } from '@/lib/queries'
import { groupByRun } from '@/lib/runs'
import { dayKey, formatClock, formatDayKey, zoneLabel } from '@/lib/time'

interface GroupedChange {
  primary: ChangeWithPark
  extraParks: { code: string; name: string; alertId: string }[]
}

/** Collapse identical cross-posted alerts captured in the same check (e.g. Golden Gate + Fort Point). */
function groupIdenticalInRun(items: ChangeWithPark[]): GroupedChange[] {
  const byKey = new Map<string, GroupedChange>()
  const out: GroupedChange[] = []
  for (const item of items) {
    const sig = [
      item.kind,
      item.row.category ?? '',
      item.row.title.trim(),
      (item.row.description ?? '').trim(),
      item.previous?.title.trim() ?? '',
      (item.previous?.description ?? '').trim(),
    ].join('\u0000')
    const existing = byKey.get(sig)
    if (existing && existing.primary.park.code !== item.park.code) {
      if (!existing.extraParks.some((p) => p.code === item.park.code)) {
        existing.extraParks.push({ code: item.park.code, name: item.park.name, alertId: item.row.nps_alert_id })
      }
    } else {
      const entry: GroupedChange = { primary: item, extraParks: [] }
      byKey.set(sig, entry)
      out.push(entry)
    }
  }
  return out
}

/**
 * Changes grouped by day, then by collector run. The time on a run is when
 * the collector saw the changes, not when NPS made them.
 */
export default function ChangeList({ changes, showPark = true, headingLevel = 2 }: { changes: ChangeWithPark[]; showPark?: boolean; headingLevel?: 2 | 3 }) {
  const days: { key: string; items: ChangeWithPark[] }[] = []
  for (const c of changes) {
    const key = dayKey(c.row.fetched_at)
    const last = days[days.length - 1]
    if (last?.key === key) last.items.push(c)
    else days.push({ key, items: [c] })
  }
  const H = headingLevel === 2 ? 'h2' : 'h3'
  return (
    <>
      {days.map((day) => (
        <section key={day.key} aria-labelledby={`day-${day.key}`} className="mb-9">
          <div className="sticky top-0 z-10 border-b-2 border-rule-strong bg-paper py-2">
            <H id={`day-${day.key}`} className="flex items-baseline justify-between text-lg font-bold">
              <span>{formatDayKey(day.key)}</span>
              <span className="text-sm font-normal text-ink-muted tabular">
                {day.items.length} {day.items.length === 1 ? 'change' : 'changes'}
              </span>
            </H>
          </div>
          {groupByRun(day.items, (c) => c.row.fetched_at).map((run) => {
            const grouped = showPark ? groupIdenticalInRun(run.items) : run.items.map((primary) => ({ primary, extraParks: [] }))
            return (
              <div key={run.at}>
                <p className="pt-3.5 text-xs font-medium uppercase tracking-[0.06em] text-ink-muted tabular">
                  <time dateTime={new Date(run.at).toISOString()}>
                    {formatClock(run.at)} {zoneLabel(run.at)}
                  </time>{' '}
                  check
                </p>
                <ol className="mt-1 border border-rule bg-surface">
                  {grouped.map((g) => (
                    <ChangeRow key={g.primary.row.id} change={g.primary} showPark={showPark} extraParks={g.extraParks} />
                  ))}
                </ol>
              </div>
            )
          })}
        </section>
      ))}
    </>
  )
}
