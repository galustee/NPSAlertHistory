import ChangeRow from '@/app/components/ChangeRow'
import type { ChangeWithPark } from '@/lib/queries'
import { groupByRun } from '@/lib/runs'
import { dayKey, formatClock, formatDayKey, zoneLabel } from '@/lib/time'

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
        <section key={day.key} aria-labelledby={`day-${day.key}`} className="mb-8">
          <div className="sticky top-0 z-10 border-b border-rule-strong py-2" style={{ background: 'var(--paper)' }}>
            <H id={`day-${day.key}`} className="flex items-baseline justify-between text-lg font-bold">
              <span>{formatDayKey(day.key)}</span>
              <span className="text-sm font-normal text-ink-muted tabular">
                {day.items.length} {day.items.length === 1 ? 'change' : 'changes'}
              </span>
            </H>
          </div>
          {groupByRun(day.items, (c) => c.row.fetched_at).map((run) => (
            <div key={run.at}>
              <p className="pt-3 text-sm text-ink-muted tabular">
                Seen in the <time dateTime={new Date(run.at).toISOString()}>{formatClock(run.at)} {zoneLabel(run.at)}</time> check
              </p>
              <ol>
                {run.items.map((c) => (
                  <ChangeRow key={c.row.id} change={c} showPark={showPark} />
                ))}
              </ol>
            </div>
          ))}
        </section>
      ))}
    </>
  )
}
