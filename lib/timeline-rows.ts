// Rows for the park timelines. No I/O.

import type { AlertRecord } from '@/lib/alert-history'
import { categoryKey, type CategoryKey } from '@/lib/categories'
import { titleStem } from '@/lib/title-stem'
import { compactAlertId } from '@/lib/paths'
import type { AlertSummary } from '@/lib/queries'
import { dayKey } from '@/lib/time'
import { alertSpan, firstNpsDay, postedDay } from '@/lib/timeline'

export interface TimelineAlert {
  id: string
  title: string
  category: CategoryKey
  /** Day it was posted (see postedDay); can be before the record began. */
  start: string
  /** Last day it is known to have been posted. */
  end: string
  ongoing: boolean
  endKnown: boolean
  /** Only when NPS moved it between categories: when each one began, oldest first. */
  categories?: { from: string; category: CategoryKey }[]
}

export function summaryToTimeline(a: AlertSummary, now: string): TimelineAlert {
  return {
    id: compactAlertId(a.npsAlertId),
    title: a.title,
    category: categoryKey(a.category),
    start: postedDay(a.firstSeenAt, a.firstNpsDate),
    end: dayKey(a.isActive ? now : (a.removedAt ?? a.latestSeenAt)),
    ongoing: a.isActive,
    endKnown: a.isActive || Boolean(a.removedAt),
  }
}

export function recordToTimeline(a: AlertRecord, now: string): TimelineAlert {
  const span = alertSpan(a, now)
  const start = postedDay(a.firstSeenAt, firstNpsDay(a))
  const categories: NonNullable<TimelineAlert['categories']> = []
  for (const v of [...a.versions].reverse()) {
    const category = categoryKey(v.category)
    if (categories[categories.length - 1]?.category === category) continue
    categories.push({ from: categories.length === 0 ? start : dayKey(v.seenAt), category })
  }
  return {
    id: compactAlertId(a.npsAlertId),
    title: a.current.title,
    category: categoryKey(a.current.category),
    start,
    end: dayKey(span.end),
    ongoing: span.ongoing,
    endKnown: span.endKnown,
    ...(categories.length > 1 ? { categories } : {}),
  }
}

export interface TimelineRow {
  title: string
  category: CategoryKey
  /** Newest first. */
  alerts: TimelineAlert[]
}

/**
 * One row per alert, except that notices a park reposts under the same heading
 * ("Hurricane Ridge Road Status 12/1") share a row. Rows still posted come
 * first, then the most recently posted.
 */
export function timelineRows(alerts: TimelineAlert[]): TimelineRow[] {
  const byStem = new Map<string, TimelineAlert[]>()
  for (const a of [...alerts].sort((x, y) => y.start.localeCompare(x.start))) {
    const key = titleStem(a.title).toLowerCase()
    const list = byStem.get(key)
    if (list) list.push(a)
    else byStem.set(key, [a])
  }
  return [...byStem.values()]
    .map((list) => {
      const lead = list.find((a) => a.ongoing) ?? list[0]
      return { title: list.length > 1 ? titleStem(lead.title) : lead.title, category: lead.category, alerts: list }
    })
    .sort(
      (a, b) =>
        Number(b.alerts.some((x) => x.ongoing)) - Number(a.alerts.some((x) => x.ongoing)) ||
        b.alerts[0].start.localeCompare(a.alerts[0].start)
    )
}
