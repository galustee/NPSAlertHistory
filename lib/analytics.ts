// Pure counts computed from the cached alert archive.
// Kept free of I/O and server-only imports so every metric is unit-testable
// and safe to share with client components.

import type { AlertRecord } from '@/lib/alert-history'
import { categoryKey, type CategoryKey } from '@/lib/categories'
import { HAZARDS } from '@/lib/hazards'
import { dayKey } from '@/lib/time'
import { firstNpsDay, monthsBetween, postedDay, RECORD_START_DAY } from '@/lib/timeline'

export type MainCategory = Exclude<CategoryKey, 'other'>

// ---------------------------------------------------------------------------
// 1. Hazard × Geography × Month
// ---------------------------------------------------------------------------

export interface HazardParkHit {
  code: string
  name: string
  total: number
  /** Count per month aligned with HazardGeography.months. */
  byMonth: number[]
}

export interface HazardGeoRow {
  label: string
  search: string
  totalAlerts: number
  totalParks: number
  byMonth: number[]
  parks: HazardParkHit[]
}

export interface HazardGeography {
  months: string[]
  totals: number[]
  rows: HazardGeoRow[]
}

export interface ParkLookupEntry {
  code: string
  name: string
}

/**
 * Maps every hazard mention to both its monthly curve and the exact parks
 * hit in each month. Leaves out alerts posted before RECORD_START_DAY.
 */
export function computeHazardGeography(
  records: AlertRecord[],
  parkById: Map<string, ParkLookupEntry>,
  months: string[]
): HazardGeography {
  const monthIdx = new Map(months.map((m, i) => [m, i]))
  const totals = months.map(() => 0)
  const perHazard = HAZARDS.map((h) => ({
    label: h.label,
    search: h.search,
    totalAlerts: 0,
    byMonth: months.map(() => 0),
    parks: new Map<string, HazardParkHit>(),
  }))

  for (const r of records) {
    const park = parkById.get(r.parkId)
    if (!park) continue
    const day = postedDay(r.firstSeenAt, firstNpsDay(r))
    if (day < RECORD_START_DAY) continue
    const mi = monthIdx.get(day.slice(0, 7))
    if (mi === undefined) continue
    totals[mi]++

    const text = r.versions.map((v) => `${v.title}\n${v.description}`).join('\n')
    for (let k = 0; k < HAZARDS.length; k++) {
      if (!HAZARDS[k].pattern.test(text)) continue
      const row = perHazard[k]
      row.totalAlerts++
      row.byMonth[mi]++
      let hit = row.parks.get(park.code)
      if (!hit) {
        hit = { code: park.code, name: park.name, total: 0, byMonth: months.map(() => 0) }
        row.parks.set(park.code, hit)
      }
      hit.total++
      hit.byMonth[mi]++
    }
  }

  return {
    months,
    totals,
    rows: perHazard.map((row) => {
      const parks = [...row.parks.values()].sort((a, b) => b.total - a.total || a.name.localeCompare(b.name))
      return {
        label: row.label,
        search: row.search,
        totalAlerts: row.totalAlerts,
        totalParks: parks.length,
        byMonth: row.byMonth,
        parks,
      }
    }),
  }
}

// ---------------------------------------------------------------------------
// 2. Park-Page Historical Dossier (12-Month Seasonality + Top Hazards)
// ---------------------------------------------------------------------------

export interface ParkMonthBar {
  month: string
  total: number
  severe: number
  closure: number
  danger: number
  caution: number
  info: number
}

export interface ParkHazardCount {
  label: string
  search: string
  count: number
}

export interface ParkDossier {
  months: ParkMonthBar[]
  topHazards: ParkHazardCount[]
  totalVersions: number
  versionsPerAlert: number
  severeShare: number
  categoryTotals: Record<MainCategory, number>
}

/**
 * Per-park 1-year historical profile for /parks/[code]: monthly seasonality,
 * recurring hazards, and category breakdown.
 */
export function computeParkDossier(records: AlertRecord[], now: string): ParkDossier {
  const months = monthsBetween(RECORD_START_DAY.slice(0, 7), dayKey(now).slice(0, 7))
  const monthIdx = new Map(months.map((m, i) => [m, i]))
  const bars: ParkMonthBar[] = months.map((month) => ({
    month,
    total: 0,
    severe: 0,
    closure: 0,
    danger: 0,
    caution: 0,
    info: 0,
  }))
  const hazardCounts = HAZARDS.map((h) => ({ label: h.label, search: h.search, count: 0 }))
  const categoryTotals: Record<MainCategory, number> = { closure: 0, danger: 0, caution: 0, info: 0 }

  let totalVersions = 0
  let severeTotal = 0

  for (const r of records) {
    totalVersions += r.versions.length
    const cat = categoryKey(r.current.category)
    const isSevere = cat === 'closure' || cat === 'danger'
    if (cat !== 'other') categoryTotals[cat]++
    if (isSevere) severeTotal++

    const day = postedDay(r.firstSeenAt, firstNpsDay(r))
    if (day >= RECORD_START_DAY) {
      const mi = monthIdx.get(day.slice(0, 7))
      if (mi !== undefined) {
        bars[mi].total++
        if (isSevere) bars[mi].severe++
        if (cat !== 'other') bars[mi][cat]++
      }
    }

    const text = r.versions.map((v) => `${v.title}\n${v.description}`).join('\n')
    for (let k = 0; k < HAZARDS.length; k++) {
      if (HAZARDS[k].pattern.test(text)) hazardCounts[k].count++
    }
  }

  const topHazards = hazardCounts
    .filter((h) => h.count > 0)
    .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label))
    .slice(0, 6)

  const count = records.length
  return {
    months: bars,
    topHazards,
    totalVersions,
    versionsPerAlert: count > 0 ? Math.round((totalVersions / count) * 10) / 10 : 0,
    severeShare: count > 0 ? Math.round((severeTotal / count) * 100) : 0,
    categoryTotals,
  }
}
