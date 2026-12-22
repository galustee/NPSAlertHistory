// Pure 1-year historical analytics computed from the cached alert archive.
// Kept free of I/O and server-only imports so every metric is unit-testable
// and safe to share with client components.

import type { AlertRecord } from '@/lib/alert-history'
import { CATEGORY_ORDER, categoryKey, type CategoryKey } from '@/lib/categories'
import { HAZARDS } from '@/lib/hazards'
import { dayKey } from '@/lib/time'
import { firstNpsDay, monthsBetween, postedDay, RECORD_START_DAY } from '@/lib/timeline'

export type MainCategory = Exclude<CategoryKey, 'other'>

export interface AnalyticsAlertInput {
  parkCode: string
  parkName: string
  npsAlertId: string
  title: string
  category: string | null
  isActive: boolean
  firstSeenAt: string
  latestSeenAt: string
  versionCount: number
  firstNpsDate: string | null
}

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
// 2. 365-Day System Pulse Calendar + Auto-Detected Multi-Park Shockwaves
// ---------------------------------------------------------------------------

export interface DailyPulseCell {
  day: string
  total: number
  severe: number
  parks: number
  severeParks: number
}

export interface ShockwaveEvent {
  day: string
  total: number
  severe: number
  parkCount: number
  topTerms: string[]
  sampleParks: { code: string; name: string }[]
}

export interface SystemPulse {
  startDay: string
  endDay: string
  days: DailyPulseCell[]
  maxTotal: number
  maxSevere: number
  totalPosted: number
  totalSevere: number
  shockwaves: ShockwaveEvent[]
}

const STOPWORDS = new Set([
  'the', 'and', 'for', 'with', 'from', 'that', 'this', 'are', 'was', 'will', 'due', 'into',
  'area', 'areas', 'park', 'parks', 'national', 'service', 'nps', 'alert', 'alerts', 'notice',
  'update', 'updated', 'advisory', 'information', 'caution', 'danger', 'all', 'not', 'has',
  'have', 'been', 'near', 'through', 'until', 'open', 'closed', 'closure', 'closures',
  'temporary', 'temporarily', 'remain', 'remains', 'effective', 'today', 'now', 'new',
  'visitor', 'visitors', 'center', 'site', 'unit', 'monument', 'historic', 'recreation',
  'memorial', 'preserve', 'seashore', 'river', 'lake', 'trail', 'trails', 'road', 'roads',
  'north', 'south', 'east', 'west', 'upper', 'lower', 'main', 'between', 'near', 'may',
  'june', 'july', 'april', 'march', 'january', 'february', 'august', 'september', 'october',
  'november', 'december', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday',
  'sunday', 'hours', 'day', 'days', 'week', 'weekend', 'year', '2025', '2026', '2027',
])

function daysBetween(startDay: string, endDay: string): string[] {
  const out: string[] = []
  const d = new Date(startDay + 'T12:00:00Z')
  const endMs = Date.parse(endDay + 'T12:00:00Z')
  while (d.getTime() <= endMs) {
    out.push(d.toISOString().slice(0, 10))
    d.setUTCDate(d.getUTCDate() + 1)
  }
  return out
}

function extractTopTerms(titles: string[], limit = 3): string[] {
  const counts = new Map<string, number>()
  for (const title of titles) {
    const seenInTitle = new Set<string>()
    const tokens = title.toLowerCase().match(/[a-z]{3,}/g) ?? []
    for (const raw of tokens) {
      if (STOPWORDS.has(raw) || seenInTitle.has(raw)) continue
      seenInTitle.add(raw)
      counts.set(raw, (counts.get(raw) ?? 0) + 1)
    }
  }
  return [...counts.entries()]
    .filter(([, c]) => c >= 2)
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, limit)
    .map(([w]) => w)
}

/**
 * Daily calendar series of new alerts posted (by honest NPS postedDay) plus
 * auto-detected multi-park shockwave days (non-adjacent local maxima).
 */
export function computeSystemPulse(alerts: AnalyticsAlertInput[], now: string, maxShockwaves = 6): SystemPulse {
  const endDay = dayKey(now)
  const startDay = RECORD_START_DAY <= endDay ? RECORD_START_DAY : endDay
  const calendar = daysBetween(startDay, endDay)

  const byDay = new Map<
    string,
    {
      total: number
      severe: number
      parks: Map<string, { code: string; name: string; count: number }>
      severeParks: Set<string>
      titles: string[]
    }
  >()

  for (const a of alerts) {
    const day = postedDay(a.firstSeenAt, a.firstNpsDate)
    if (day < startDay || day > endDay) continue
    let bucket = byDay.get(day)
    if (!bucket) {
      bucket = { total: 0, severe: 0, parks: new Map(), severeParks: new Set(), titles: [] }
      byDay.set(day, bucket)
    }
    bucket.total++
    bucket.titles.push(a.title)
    const key = categoryKey(a.category)
    const isSevere = key === 'closure' || key === 'danger'
    if (isSevere) {
      bucket.severe++
      bucket.severeParks.add(a.parkCode)
    }
    const p = bucket.parks.get(a.parkCode)
    if (p) p.count++
    else bucket.parks.set(a.parkCode, { code: a.parkCode, name: a.parkName, count: 1 })
  }

  let maxTotal = 0
  let maxSevere = 0
  let totalPosted = 0
  let totalSevere = 0

  const days: DailyPulseCell[] = calendar.map((day) => {
    const b = byDay.get(day)
    const total = b?.total ?? 0
    const severe = b?.severe ?? 0
    const parks = b?.parks.size ?? 0
    const severeParks = b?.severeParks.size ?? 0
    if (total > maxTotal) maxTotal = total
    if (severe > maxSevere) maxSevere = severe
    totalPosted += total
    totalSevere += severe
    return { day, total, severe, parks, severeParks }
  })

  // Detect non-adjacent multi-park shockwave peaks (at least 3 days apart).
  const candidates = [...byDay.entries()]
    .map(([day, b]) => ({
      day,
      total: b.total,
      severe: b.severe,
      parkCount: b.parks.size,
      titles: b.titles,
      sampleParks: [...b.parks.values()]
        .sort((a, b2) => b2.count - a.count || a.name.localeCompare(b2.name))
        .slice(0, 3)
        .map(({ code, name }) => ({ code, name })),
    }))
    .filter((c) => c.parkCount >= 2 || c.total >= 3)
    .sort((a, b) => b.parkCount - a.parkCount || b.severe - a.severe || b.total - a.total || b.day.localeCompare(a.day))

  const shockwaves: ShockwaveEvent[] = []
  for (const c of candidates) {
    if (shockwaves.length >= maxShockwaves) break
    const cMs = Date.parse(c.day + 'T12:00:00Z')
    const tooClose = shockwaves.some((s) => Math.abs(Date.parse(s.day + 'T12:00:00Z') - cMs) < 3 * 86_400_000)
    if (tooClose) continue
    shockwaves.push({
      day: c.day,
      total: c.total,
      severe: c.severe,
      parkCount: c.parkCount,
      topTerms: extractTopTerms(c.titles),
      sampleParks: c.sampleParks,
    })
  }

  return {
    startDay,
    endDay,
    days,
    maxTotal,
    maxSevere,
    totalPosted,
    totalSevere,
    shockwaves,
  }
}

// ---------------------------------------------------------------------------
// 3. Park Alert Behavior Quadrant (2D Scatterplot)
// ---------------------------------------------------------------------------

export interface ParkBehaviorPoint {
  code: string
  name: string
  group: string
  alerts: number
  versions: number
  versionsPerAlert: number
  active: number
  severeAlerts: number
  /** Fraction of alerts classified as Park Closure or Danger (0..1). */
  severeShare: number
  /** Fraction of active alerts untouched for 180+ days (0..1). */
  staleActiveShare: number
}

export interface ParkBehaviorSummary {
  points: ParkBehaviorPoint[]
  medianAlerts: number
  medianVersionsPerAlert: number
  medianSevereShare: number
}

function median(values: number[]): number {
  if (values.length === 0) return 0
  const sorted = [...values].sort((a, b) => a - b)
  const mid = Math.floor(sorted.length / 2)
  return sorted.length % 2 === 1 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2
}

/**
 * Per-park operational profile over the full archive: alert volume vs. edit
 * frequency vs. closure/danger severity share.
 */
export function computeParkBehavior(
  alerts: AnalyticsAlertInput[],
  parks: { code: string; name: string; group: string }[],
  now: string,
  excludeCodes: Set<string> = new Set()
): ParkBehaviorSummary {
  const staleCutoff = new Date(Date.parse(now) - 180 * 86_400_000).toISOString()
  const parkMeta = new Map(parks.map((p) => [p.code, p]))
  const agg = new Map<
    string,
    { alerts: number; versions: number; active: number; severe: number; staleActive: number; name: string }
  >()

  for (const a of alerts) {
    if (excludeCodes.has(a.parkCode)) continue
    let s = agg.get(a.parkCode)
    if (!s) {
      s = { alerts: 0, versions: 0, active: 0, severe: 0, staleActive: 0, name: a.parkName }
      agg.set(a.parkCode, s)
    }
    s.alerts++
    s.versions += a.versionCount
    const key = categoryKey(a.category)
    if (key === 'closure' || key === 'danger') s.severe++
    if (a.isActive) {
      s.active++
      if (a.latestSeenAt < staleCutoff) s.staleActive++
    }
  }

  const allPoints: ParkBehaviorPoint[] = [...agg.entries()].map(([code, s]) => {
    const meta = parkMeta.get(code)
    return {
      code,
      name: meta?.name ?? s.name,
      group: meta?.group ?? 'Other',
      alerts: s.alerts,
      versions: s.versions,
      versionsPerAlert: Math.round((s.versions / Math.max(1, s.alerts)) * 100) / 100,
      active: s.active,
      severeAlerts: s.severe,
      severeShare: Math.round((s.severe / Math.max(1, s.alerts)) * 1000) / 1000,
      staleActiveShare: s.active > 0 ? Math.round((s.staleActive / s.active) * 1000) / 1000 : 0,
    }
  })

  // On full production datasets (~400 parks), filter noise from 1–2 alert units;
  // on small fixture datasets, keep every unit so the chart stays informative.
  const filtered = allPoints.length > 25 ? allPoints.filter((p) => p.alerts >= 3) : allPoints
  filtered.sort((a, b) => b.alerts - a.alerts || b.versionsPerAlert - a.versionsPerAlert)

  return {
    points: filtered,
    medianAlerts: Math.round(median(filtered.map((p) => p.alerts)) * 10) / 10,
    medianVersionsPerAlert: Math.round(median(filtered.map((p) => p.versionsPerAlert)) * 100) / 100,
    medianSevereShare: Math.round(median(filtered.map((p) => p.severeShare)) * 1000) / 1000,
  }
}

// ---------------------------------------------------------------------------
// 4. Category Escalations & Downgrades (4×4 Transition Matrix)
// ---------------------------------------------------------------------------

export interface CategoryTransitionExample {
  parkCode: string
  parkName: string
  npsAlertId: string
  title: string
  /** 1-based version number where the category changed (for #vN links). */
  versionNumber: number
  seenAt: string
  from: MainCategory
  to: MainCategory
}

export interface CategoryTransitionSummary {
  /** Ordered from lowest severity to highest: info, caution, danger, closure. */
  order: MainCategory[]
  /** matrix[fromIdx][toIdx] = count of version transitions. */
  counts: number[][]
  /** Up to 8 most recent examples per cell key `${from}->${to}`. */
  examples: Record<string, CategoryTransitionExample[]>
  escalations: number
  downgrades: number
  totalTransitions: number
}

/** Severity ascending: info (0) < caution (1) < danger (2) < closure (3). */
export const SEVERITY_ASC: MainCategory[] = ['info', 'caution', 'danger', 'closure']

/**
 * Counts every alert version where NPS changed the category (escalations vs
 * downgrades) and captures direct #vN diff links for every cell.
 */
export function computeCategoryTransitions(
  records: AlertRecord[],
  parkById: Map<string, ParkLookupEntry>
): CategoryTransitionSummary {
  const rank = new Map<MainCategory, number>(SEVERITY_ASC.map((k, i) => [k, i]))
  const counts = SEVERITY_ASC.map(() => SEVERITY_ASC.map(() => 0))
  const bucketed = new Map<string, CategoryTransitionExample[]>()
  let escalations = 0
  let downgrades = 0

  for (const r of records) {
    if (r.versions.length < 2) continue
    const park = parkById.get(r.parkId)
    if (!park) continue
    // r.versions is newest-first; walk oldest-to-newest so versionNumber is 1-based.
    const oldestFirst = [...r.versions].reverse()
    for (let i = 1; i < oldestFirst.length; i++) {
      const prevKey = categoryKey(oldestFirst[i - 1].category)
      const currKey = categoryKey(oldestFirst[i].category)
      if (prevKey === currKey || prevKey === 'other' || currKey === 'other') continue
      const fromIdx = rank.get(prevKey)!
      const toIdx = rank.get(currKey)!
      counts[fromIdx][toIdx]++
      if (toIdx > fromIdx) escalations++
      else downgrades++

      const cellKey = `${prevKey}->${currKey}`
      const list = bucketed.get(cellKey) ?? []
      list.push({
        parkCode: park.code,
        parkName: park.name,
        npsAlertId: r.npsAlertId,
        title: oldestFirst[i].title,
        versionNumber: i + 1,
        seenAt: oldestFirst[i].seenAt,
        from: prevKey,
        to: currKey,
      })
      bucketed.set(cellKey, list)
    }
  }

  const examples: Record<string, CategoryTransitionExample[]> = {}
  for (const [key, list] of bucketed) {
    list.sort((a, b) => b.seenAt.localeCompare(a.seenAt))
    examples[key] = list.slice(0, 8)
  }

  return {
    order: SEVERITY_ASC,
    counts,
    examples,
    escalations,
    downgrades,
    totalTransitions: escalations + downgrades,
  }
}

// ---------------------------------------------------------------------------
// 5. Park-Page Historical Dossier (12-Month Seasonality + Top Hazards)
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

export { CATEGORY_ORDER }
