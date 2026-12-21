// The homepage list: every closure and danger alert posted now, newest first.

import { categoryKey } from '@/lib/categories'
import { alertPath } from '@/lib/paths'
import type { AlertSummary } from '@/lib/queries'
import { dayKey } from '@/lib/time'
import { postedDay } from '@/lib/timeline'

export interface CurrentSevereAlert {
  id: string
  href: string
  title: string
  category: 'closure' | 'danger'
  /** Every park that posted the same title on the same day; the first one leads. */
  parks: { code: string; name: string }[]
  /** Day it was posted or last reworded, YYYY-MM-DD. Parks often reuse one alert for each new closure. */
  day: string
  /** True when `day` is a later rewording and not the day it was posted. */
  updated: boolean
  isNationalPark: boolean
  /** Titled as a holiday closure. In December these outnumber everything else. */
  holiday: boolean
}

const HOLIDAY = /\b(christmas|new year[\u2019']?s?|thanksgiving|holidays?)\b/i

export function isHolidayTitle(title: string): boolean {
  return HOLIDAY.test(title)
}

export function currentSevereAlerts(alerts: AlertSummary[], nationalParkCodes: ReadonlySet<string>): CurrentSevereAlert[] {
  const groups = new Map<string, CurrentSevereAlert & { seenAt: string }>()
  for (const a of alerts) {
    if (!a.isActive) continue
    const category = categoryKey(a.category)
    if (category !== 'closure' && category !== 'danger') continue
    const posted = postedDay(a.firstSeenAt, a.firstNpsDate)
    const changed = dayKey(a.latestSeenAt)
    const updated = a.versionCount > 1 && changed > posted
    const day = updated ? changed : posted
    const isNationalPark = nationalParkCodes.has(a.parkCode)
    // National parks group apart from other sites so the scope toggle never hides one behind the other.
    const key = `${day}|${category}|${isNationalPark}|${a.title}`
    const existing = groups.get(key)
    if (existing) {
      if (!existing.parks.some((p) => p.code === a.parkCode)) existing.parks.push({ code: a.parkCode, name: a.parkName })
      continue
    }
    groups.set(key, {
      id: `${a.parkCode}-${a.npsAlertId}`,
      href: alertPath(a.parkCode, a.npsAlertId, a.title),
      title: a.title,
      category,
      parks: [{ code: a.parkCode, name: a.parkName }],
      day,
      updated,
      isNationalPark,
      holiday: isHolidayTitle(a.title),
      seenAt: a.latestSeenAt,
    })
  }
  return [...groups.values()]
    .sort((a, b) => b.day.localeCompare(a.day) || b.seenAt.localeCompare(a.seenAt) || a.title.localeCompare(b.title))
    .map((group) => ({
      id: group.id,
      href: group.href,
      title: group.title,
      category: group.category,
      parks: group.parks,
      day: group.day,
      updated: group.updated,
      isNationalPark: group.isNationalPark,
      holiday: group.holiday,
    }))
}
