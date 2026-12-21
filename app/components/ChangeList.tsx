import ChangeRow from '@/app/components/ChangeRow'
import type { ChangeWithPark } from '@/lib/queries'
import { dayKey, formatDayKey } from '@/lib/time'

interface GroupedChange {
  primary: ChangeWithPark
  extraParks: { code: string; name: string; alertId: string }[]
}

/** Collapse identical cross-posted alerts captured on the same day (e.g. Golden Gate + Fort Point). */
function groupIdenticalInDay(items: ChangeWithPark[]): GroupedChange[] {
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
 * Alerts grouped by day directly on paper with hairline dividers.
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
      {days.map((day) => {
        const grouped = showPark ? groupIdenticalInDay(day.items) : day.items.map((primary) => ({ primary, extraParks: [] }))
        return (
          <section key={day.key} aria-labelledby={`day-${day.key}`} className="mb-9">
            <div className="sticky top-0 z-10 border-b border-rule-strong bg-paper py-2">
              <H id={`day-${day.key}`} className="flex items-baseline justify-between text-base font-semibold">
                <span>{formatDayKey(day.key)}</span>
                <span className="font-mono text-xs font-normal text-ink-muted tabular">
                  {grouped.length} {grouped.length === 1 ? 'alert' : 'alerts'}
                </span>
              </H>
            </div>
            <ol className="divide-y divide-rule border-b border-rule">
              {grouped.map((g) => (
                <ChangeRow key={g.primary.row.id} change={g.primary} showPark={showPark} extraParks={g.extraParks} />
              ))}
            </ol>
          </section>
        )
      })}
    </>
  )
}
