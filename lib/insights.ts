// System-wide figures for /insights, computed from the cached site index.
// Each figure is also served as CSV from /insights/data/<name>.csv.

import type { AlertSummary, ParkSummary } from '@/lib/queries'
import { CATEGORY_ORDER, categoryKey, type CategoryKey } from '@/lib/categories'
import { dayKey } from '@/lib/time'
import { RECORD_START_DAY, weekOf, weeksBetween } from '@/lib/timeline'

export interface WeeklySeries {
  weeks: string[]
  counts: Record<Exclude<CategoryKey, 'other'>, number[]>
}

/**
 * Alerts first seen each week, by category. The first week is left out:
 * everything already live on January 3, 2026 was "first seen" then.
 */
export function weeklyNew(alerts: AlertSummary[], now: string): WeeklySeries {
  const firstWeek = weekOf(RECORD_START_DAY)
  const weeks = weeksBetween(RECORD_START_DAY, dayKey(now)).filter((w) => w !== firstWeek)
  const index = new Map(weeks.map((w, i) => [w, i]))
  const counts = Object.fromEntries(CATEGORY_ORDER.map((k) => [k, weeks.map(() => 0)])) as WeeklySeries['counts']
  for (const a of alerts) {
    const key = categoryKey(a.category)
    if (key === 'other') continue
    const i = index.get(weekOf(dayKey(a.firstSeenAt)))
    if (i !== undefined) counts[key][i]++
  }
  return { weeks, counts }
}

export function longestRunning(alerts: AlertSummary[], n = 10): AlertSummary[] {
  return alerts
    .filter((a) => a.isActive)
    .sort((a, b) => a.firstSeenAt.localeCompare(b.firstSeenAt) || b.versionCount - a.versionCount)
    .slice(0, n)
}

export function mostEdited(alerts: AlertSummary[], n = 10): AlertSummary[] {
  return alerts.filter((a) => a.versionCount > 1).sort((a, b) => b.versionCount - a.versionCount || a.title.localeCompare(b.title)).slice(0, n)
}

export interface ParkActivity {
  code: string
  name: string
  alerts: number
  wordings: number
  current: number
}

/** Parks ranked by recorded wordings (new alerts plus edits). */
export function busiestParks(alerts: AlertSummary[], parks: ParkSummary[], n = 10): ParkActivity[] {
  const by = new Map<string, ParkActivity>()
  const names = new Map(parks.map((p) => [p.code, p.name]))
  for (const a of alerts) {
    const p = by.get(a.parkCode) ?? { code: a.parkCode, name: names.get(a.parkCode) ?? a.parkName, alerts: 0, wordings: 0, current: 0 }
    p.alerts++
    p.wordings += a.versionCount
    if (a.isActive) p.current++
    by.set(a.parkCode, p)
  }
  return [...by.values()].sort((a, b) => b.wordings - a.wordings || b.alerts - a.alerts).slice(0, n)
}

function csvCell(v: unknown): string {
  const s = v === null || v === undefined ? '' : String(v)
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
}

export function toCsv(header: string[], rows: unknown[][]): string {
  return [header, ...rows].map((r) => r.map(csvCell).join(',')).join('\n') + '\n'
}
