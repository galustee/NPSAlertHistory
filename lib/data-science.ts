// Pure data-science analytics for Landlog's historical alert archive.
// Zero I/O and no server-only imports so every estimator is unit-testable
// and safe to import in client components.

import { REMOVALS_TRACKED_SINCE, type AlertRecord, type AlertVersion } from '@/lib/alert-history'
import { CATEGORY_ORDER, categoryKey, type CategoryKey } from '@/lib/categories'
import { HAZARDS } from '@/lib/hazards'
import type { AnalyticsAlertInput, MainCategory, ParkBehaviorPoint, ParkLookupEntry } from '@/lib/analytics'
import { dayKey } from '@/lib/time'
import { firstNpsDay, postedBeforeRecord, postedDay, RECORD_START_DAY, type Span } from '@/lib/timeline'

const DAY_MS = 86_400_000

export type { MainCategory }
export type SurvivalCategory = MainCategory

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

// ---------------------------------------------------------------------------
// 1. Circular peak-month seriation (replaces noisy argmax ordering)
// ---------------------------------------------------------------------------

/**
 * Computes the circular mean month index in [0, 12) for a 12-month (or cyclic)
 * count vector. Returns `null` when total count is 0.
 */
export function circularPeakMonth(counts: number[]): number | null {
  const n = counts.length
  if (n === 0) return null
  let sinSum = 0
  let cosSum = 0
  let total = 0
  for (let i = 0; i < n; i++) {
    const v = counts[i] ?? 0
    if (v <= 0) continue
    const angle = (2 * Math.PI * (i % 12)) / 12
    sinSum += v * Math.sin(angle)
    cosSum += v * Math.cos(angle)
    total += v
  }
  if (total === 0) return null
  // Perfectly uniform vectors have ~0 resultant length; fall back to argmax.
  if (Math.hypot(sinSum, cosSum) < 1e-6 * total) {
    return counts.indexOf(Math.max(...counts))
  }
  const rad = Math.atan2(sinSum, cosSum)
  return ((rad / (2 * Math.PI)) * 12 + 12) % 12
}

// ---------------------------------------------------------------------------
// 2. Daily Concurrent Active Alert Stock + Turnover
// ---------------------------------------------------------------------------

export interface ActiveStockDay {
  day: string
  closure: number
  danger: number
  caution: number
  info: number
  total: number
  /** Distinct new alerts first posted on this day (excluding pre-record). */
  posted: number
  /** Alerts ending on this day with an exact `removedAt` timestamp (Era 2). */
  removedExact: number
  /** Alerts last seen on this day without exact removal time (Era 1 lower bound). */
  endedUnrecorded: number
}

export interface ActiveStockSeries {
  startDay: string
  endDay: string
  days: ActiveStockDay[]
  maxStock: number
  maxPosted: number
  totalAlertsIncluded: number
  preRecordCount: number
  exactRemovalCount: number
  unrecordedEndCount: number
}

export interface StockAlertInput extends AnalyticsAlertInput {
  removedAt?: string | null
}

/**
 * Daily concurrent live alert stock stacked by category from RECORD_START_DAY
 * through `now`. Stock is far less distorted by polling frequency drops than
 * raw daily posting counts. For Era 1 inactive alerts without `removedAt`,
 * `latestSeenAt` is used as a conservative lower-bound end date and flagged
 * in `unrecordedEndCount`.
 */
export function computeActiveStockSeries(alerts: StockAlertInput[], now: string): ActiveStockSeries {
  const endDay = dayKey(now)
  const startDay = RECORD_START_DAY <= endDay ? RECORD_START_DAY : endDay
  const calendar = daysBetween(startDay, endDay)
  const len = calendar.length
  const idxMap = new Map(calendar.map((d, i) => [d, i]))

  const diff: Record<MainCategory, number[]> = {
    closure: new Array(len + 1).fill(0),
    danger: new Array(len + 1).fill(0),
    caution: new Array(len + 1).fill(0),
    info: new Array(len + 1).fill(0),
  }
  const posted = new Array(len).fill(0)
  const removedExact = new Array(len).fill(0)
  const endedUnrecorded = new Array(len).fill(0)

  let preRecordCount = 0
  let exactRemovalCount = 0
  let unrecordedEndCount = 0
  let totalAlertsIncluded = 0

  for (const a of alerts) {
    const cat = categoryKey(a.category)
    const pDay = postedDay(a.firstSeenAt, a.firstNpsDate)
    const isPreRecord = pDay < startDay
    if (isPreRecord) preRecordCount++

    const startIdx = isPreRecord ? 0 : idxMap.get(pDay)
    if (startIdx === undefined) continue
    totalAlertsIncluded++

    if (!isPreRecord) posted[startIdx]++

    let endIdx = len - 1
    if (!a.isActive) {
      if (a.removedAt) {
        exactRemovalCount++
        const rDay = dayKey(a.removedAt)
        const ri = idxMap.get(rDay)
        if (ri !== undefined) {
          removedExact[ri]++
          endIdx = Math.max(startIdx, ri)
        } else if (rDay < startDay) {
          continue
        }
      } else {
        unrecordedEndCount++
        const lDay = dayKey(a.latestSeenAt)
        const li = idxMap.get(lDay)
        if (li !== undefined) {
          endedUnrecorded[li]++
          endIdx = Math.max(startIdx, li)
        } else if (lDay < startDay) {
          continue
        }
      }
    }

    if (cat !== 'other') {
      diff[cat][startIdx]++
      diff[cat][endIdx + 1]--
    }
  }

  let cClosure = 0
  let cDanger = 0
  let cCaution = 0
  let cInfo = 0
  let maxStock = 0
  let maxPosted = 0

  const days: ActiveStockDay[] = calendar.map((day, i) => {
    cClosure += diff.closure[i]
    cDanger += diff.danger[i]
    cCaution += diff.caution[i]
    cInfo += diff.info[i]
    const total = cClosure + cDanger + cCaution + cInfo
    if (total > maxStock) maxStock = total
    if (posted[i] > maxPosted) maxPosted = posted[i]
    return {
      day,
      closure: cClosure,
      danger: cDanger,
      caution: cCaution,
      info: cInfo,
      total,
      posted: posted[i],
      removedExact: removedExact[i],
      endedUnrecorded: endedUnrecorded[i],
    }
  })

  return {
    startDay,
    endDay,
    days,
    maxStock,
    maxPosted,
    totalAlertsIncluded,
    preRecordCount,
    exactRemovalCount,
    unrecordedEndCount,
  }
}

// ---------------------------------------------------------------------------
// 3. Alert Survival / Half-Life Curves (Kaplan–Meier + Censoring Disclosure)
// ---------------------------------------------------------------------------

export interface SurvivalPoint {
  day: number
  survival: number
  ciLow: number
  ciHigh: number
  atRisk: number
  events: number
  censored: number
}

export interface CategorySurvivalCurve {
  category: MainCategory
  n: number
  events: number
  rightCensored: number
  exactRemoved: number
  unrecordedRemoved: number
  medianDays: number | null
  points: SurvivalPoint[]
}

export interface SurvivalSummary {
  curves: CategorySurvivalCurve[]
  totalObserved: number
  excludedLeftCensored: number
  exactRemovedCount: number
  unrecordedEndCount: number
  stillActiveCount: number
  maxDay: number
}

interface Obs {
  days: number
  event: boolean // true = observed ended/removed, false = still active (right-censored)
  exactEnd: boolean
}

function fitKaplanMeier(obs: Obs[]): { points: SurvivalPoint[]; medianDays: number | null } {
  if (obs.length === 0) return { points: [], medianDays: null }

  // Group by rounded integer days (min 0.5d so sub-day alerts plot cleanly on log axis).
  const byDay = new Map<number, { events: number; censored: number }>()
  for (const o of obs) {
    const d = Math.max(0.5, o.days < 1 ? 0.5 : Math.round(o.days))
    const bucket = byDay.get(d) ?? { events: 0, censored: 0 }
    if (o.event) bucket.events++
    else bucket.censored++
    byDay.set(d, bucket)
  }

  const times = [...byDay.keys()].sort((a, b) => a - b)
  let atRisk = obs.length
  let s = 1
  let greenwoodSum = 0
  let medianDays: number | null = null

  const points: SurvivalPoint[] = [{ day: 0, survival: 1, ciLow: 1, ciHigh: 1, atRisk, events: 0, censored: 0 }]

  for (const t of times) {
    const { events, censored } = byDay.get(t)!
    if (events > 0 && atRisk > 0) {
      s *= 1 - events / atRisk
      if (atRisk > events) {
        greenwoodSum += events / (atRisk * (atRisk - events))
      }
      const se = s * Math.sqrt(greenwoodSum)
      const ciLow = Math.max(0, Math.min(1, s - 1.96 * se))
      const ciHigh = Math.max(0, Math.min(1, s + 1.96 * se))
      points.push({ day: t, survival: s, ciLow, ciHigh, atRisk, events, censored })
      if (medianDays === null && s <= 0.5) medianDays = t
    } else if (censored > 0) {
      const se = s * Math.sqrt(greenwoodSum)
      const ciLow = Math.max(0, Math.min(1, s - 1.96 * se))
      const ciHigh = Math.max(0, Math.min(1, s + 1.96 * se))
      points.push({ day: t, survival: s, ciLow, ciHigh, atRisk, events: 0, censored })
    }
    atRisk -= events + censored
  }

  return { points, medianDays }
}

/**
 * Computes Kaplan–Meier survival curves per NPS category using observed
 * lifespans. Left-censored alerts (already live before RECORD_START_DAY) are
 * explicitly excluded and tallied so they never bias the curve upward.
 * Era 1 inactive alerts without `removedAt` use `latestSeenAt` (lower-bound
 * observed lifespan) and are tallied in `unrecordedEndCount`.
 */
export function computeSurvivalCurves(alerts: StockAlertInput[], now: string): SurvivalSummary {
  const nowMs = Date.parse(now)
  const buckets: Record<MainCategory, Obs[]> = {
    closure: [],
    danger: [],
    caution: [],
    info: [],
  }

  let excludedLeftCensored = 0
  let exactRemovedCount = 0
  let unrecordedEndCount = 0
  let stillActiveCount = 0
  let maxDay = 1

  for (const a of alerts) {
    const cat = categoryKey(a.category)
    if (cat === 'other') continue
    if (postedBeforeRecord(a.firstSeenAt, a.firstNpsDate)) {
      excludedLeftCensored++
      continue
    }
    const startMs = Date.parse(postedDay(a.firstSeenAt, a.firstNpsDate) + 'T12:00:00Z')
    let endMs: number
    let event: boolean
    let exactEnd: boolean

    if (a.isActive) {
      endMs = nowMs
      event = false
      exactEnd = false
      stillActiveCount++
    } else if (a.removedAt) {
      endMs = Date.parse(a.removedAt)
      event = true
      exactEnd = true
      exactRemovedCount++
    } else {
      endMs = Date.parse(a.latestSeenAt)
      event = true
      exactEnd = false
      unrecordedEndCount++
    }

    const days = Math.max(0.5, (endMs - startMs) / DAY_MS)
    if (days > maxDay) maxDay = days
    buckets[cat].push({ days, event, exactEnd })
  }

  const curves: CategorySurvivalCurve[] = (CATEGORY_ORDER as MainCategory[]).map((category) => {
    const obs = buckets[category]
    const { points, medianDays } = fitKaplanMeier(obs)
    const events = obs.filter((o) => o.event).length
    const rightCensored = obs.length - events
    const exactRemoved = obs.filter((o) => o.event && o.exactEnd).length
    const unrecordedRemoved = events - exactRemoved
    return {
      category,
      n: obs.length,
      events,
      rightCensored,
      exactRemoved,
      unrecordedRemoved,
      medianDays,
      points,
    }
  })

  return {
    curves,
    totalObserved: curves.reduce((s, c) => s + c.n, 0),
    excludedLeftCensored,
    exactRemovedCount,
    unrecordedEndCount,
    stillActiveCount,
    maxDay: Math.ceil(maxDay),
  }
}

// ---------------------------------------------------------------------------
// 4. Wilson Score Binomial Funnel (Small-Denominator Rigor for Park Scatter)
// ---------------------------------------------------------------------------

export interface FunnelBound {
  n: number
  low: number
  high: number
}

export interface WilsonFunnelResult {
  meanShare: number
  totalAlerts: number
  totalSevere: number
  bounds: FunnelBound[]
  statusByCode: Record<string, 'above' | 'within' | 'below'>
}

const Z_95 = 1.959963984540054

/**
 * Wilson score 95% confidence interval for observing proportion `k / n`
 * when true underlying proportion is `p0`. Used to draw smooth funnel
 * contours that distinguish real high-severity parks from tiny-n noise.
 */
export function wilsonInterval(p0: number, n: number, z = Z_95): { low: number; high: number } {
  if (n <= 0) return { low: 0, high: 1 }
  // Exact predictive CI around baseline rate p0 (Agresti-Coull / Wilson inverted).
  const se = Math.sqrt((p0 * (1 - p0)) / n)
  const low = Math.max(0, p0 - z * se)
  const high = Math.min(1, p0 + z * se)
  return { low, high }
}

export function computeWilsonFunnel(points: ParkBehaviorPoint[]): WilsonFunnelResult {
  const totalAlerts = points.reduce((s, p) => s + p.alerts, 0)
  const totalSevere = points.reduce((s, p) => s + p.severeAlerts, 0)
  const meanShare = totalAlerts > 0 ? totalSevere / totalAlerts : 0

  const minN = Math.max(1, Math.min(...points.map((p) => p.alerts), 3))
  const maxN = Math.max(10, ...points.map((p) => p.alerts))
  const bounds: FunnelBound[] = []
  const steps = 48
  const logMin = Math.log10(minN)
  const logMax = Math.log10(maxN)
  for (let i = 0; i <= steps; i++) {
    const n = Math.pow(10, logMin + ((logMax - logMin) * i) / steps)
    const { low, high } = wilsonInterval(meanShare, n)
    bounds.push({ n, low, high })
  }

  const statusByCode: Record<string, 'above' | 'within' | 'below'> = {}
  for (const p of points) {
    const { low, high } = wilsonInterval(meanShare, p.alerts)
    if (p.severeShare > high) statusByCode[p.code] = 'above'
    else if (p.severeShare < low) statusByCode[p.code] = 'below'
    else statusByCode[p.code] = 'within'
  }

  return { meanShare, totalAlerts, totalSevere, bounds, statusByCode }
}

// ---------------------------------------------------------------------------
// 5. Active Alert Age & Staleness Points (for Beeswarm / Dot Strip)
// ---------------------------------------------------------------------------

export interface ActiveAgePoint {
  parkCode: string
  parkName: string
  npsAlertId: string
  title: string
  category: CategoryKey
  daysLive: number
  daysUnchanged: number
  firstSeenAt: string
  latestSeenAt: string
  versionCount: number
  preRecord: boolean
}

export interface ActiveAgeSummary {
  points: ActiveAgePoint[]
  preRecordCount: number
  medianDaysLive: number
  medianDaysUnchanged: number
  maxDaysLive: number
  maxDaysUnchanged: number
}

function median(values: number[]): number {
  if (values.length === 0) return 0
  const s = [...values].sort((a, b) => a - b)
  const m = Math.floor(s.length / 2)
  return s.length % 2 === 1 ? s[m] : (s[m - 1] + s[m]) / 2
}

export function computeActiveAgePoints(alerts: AnalyticsAlertInput[], now: string): ActiveAgeSummary {
  const nowMs = Date.parse(now)
  const points: ActiveAgePoint[] = []
  let preRecordCount = 0

  for (const a of alerts) {
    if (!a.isActive) continue
    const preRecord = postedBeforeRecord(a.firstSeenAt, a.firstNpsDate)
    if (preRecord) preRecordCount++
    const postedMs = Date.parse(postedDay(a.firstSeenAt, a.firstNpsDate) + 'T12:00:00Z')
    const daysLive = Math.max(0, Math.floor((nowMs - postedMs) / DAY_MS))
    const daysUnchanged = Math.max(0, Math.floor((nowMs - Date.parse(a.latestSeenAt)) / DAY_MS))
    points.push({
      parkCode: a.parkCode,
      parkName: a.parkName,
      npsAlertId: a.npsAlertId,
      title: a.title,
      category: categoryKey(a.category),
      daysLive,
      daysUnchanged,
      firstSeenAt: a.firstSeenAt,
      latestSeenAt: a.latestSeenAt,
      versionCount: a.versionCount,
      preRecord,
    })
  }

  points.sort((a, b) => b.daysUnchanged - a.daysUnchanged || b.daysLive - a.daysLive)

  const liveAges = points.filter((p) => !p.preRecord).map((p) => p.daysLive)
  const unchangedAges = points.map((p) => p.daysUnchanged)

  return {
    points,
    preRecordCount,
    medianDaysLive: Math.round(median(liveAges)),
    medianDaysUnchanged: Math.round(median(unchangedAges)),
    maxDaysLive: Math.max(1, ...points.map((p) => p.daysLive)),
    maxDaysUnchanged: Math.max(1, ...points.map((p) => p.daysUnchanged)),
  }
}

// ---------------------------------------------------------------------------
// 6. Latitude-Band × Month Hazard Seasonality
// ---------------------------------------------------------------------------

export interface LatBandMeta {
  key: string
  label: string
  minLat: number
  maxLat: number
  /** Distinct NPS parks present in this band in the archive. */
  parkCount: number
}

export interface LatHazardPanel {
  label: string
  search: string
  totalAlerts: number
  peakMonth: number | null
  /** Matrix[bandIdx][monthIdx] = distinct parks mentioning hazard that month. */
  parkCounts: number[][]
  /** Matrix[bandIdx][monthIdx] = alert count mentioning hazard that month. */
  alertCounts: number[][]
  /** Matrix[bandIdx][monthIdx] = parkCounts / band.parkCount (0..1). */
  prevalence: number[][]
  maxPrevalence: number
}

export interface LatSeasonalityData {
  months: string[]
  /** Bands ordered north-to-south so northern latitudes sit at the top of each panel. */
  bands: LatBandMeta[]
  panels: LatHazardPanel[]
  maxGlobalPrevalence: number
  parksMapped: number
}

const LAT_BANDS: { key: string; label: string; minLat: number; maxLat: number }[] = [
  { key: 'n50', label: '50°N+ (AK)', minLat: 50, maxLat: 90 },
  { key: 'n45_50', label: '45°–50°N', minLat: 45, maxLat: 50 },
  { key: 'n40_45', label: '40°–45°N', minLat: 40, maxLat: 45 },
  { key: 'n35_40', label: '35°–40°N', minLat: 35, maxLat: 40 },
  { key: 'n30_35', label: '30°–35°N', minLat: 30, maxLat: 35 },
  { key: 's30', label: '<30°N (FL/HI)', minLat: -90, maxLat: 30 },
]

/**
 * Computes Latitude Band × Month hazard prevalence across all mapped parks.
 * Uses distinct parks hit / total parks in band so high-density bands don't
 * masquerade as more hazardous than sparse Alaska or desert bands.
 */
export function computeLatSeasonality(
  records: AlertRecord[],
  parkById: Map<string, ParkLookupEntry>,
  latByCode: Map<string, number>,
  months: string[]
): LatSeasonalityData {
  const monthIdx = new Map(months.map((m, i) => [m, i]))

  // Determine which latitude bands actually have mapped parks in this archive.
  const parksInBand = new Map<string, Set<string>>()
  const bandForPark = new Map<string, number>()

  const uniqueParkCodes = new Set<string>()
  for (const r of records) {
    const p = parkById.get(r.parkId)
    if (p) uniqueParkCodes.add(p.code)
  }
  for (const p of parkById.values()) uniqueParkCodes.add(p.code)

  let parksMapped = 0
  for (const code of uniqueParkCodes) {
    const lat = latByCode.get(code)
    if (lat === undefined || !Number.isFinite(lat)) continue
    const b = LAT_BANDS.find((band) => lat >= band.minLat && lat < band.maxLat)
    if (!b) continue
    parksMapped++
    let set = parksInBand.get(b.key)
    if (!set) {
      set = new Set()
      parksInBand.set(b.key, set)
    }
    set.add(code)
  }

  const activeBands: LatBandMeta[] = LAT_BANDS.filter((b) => (parksInBand.get(b.key)?.size ?? 0) > 0).map((b) => ({
    ...b,
    parkCount: parksInBand.get(b.key)!.size,
  }))

  activeBands.forEach((b, bi) => {
    for (const code of parksInBand.get(b.key) ?? []) bandForPark.set(code, bi)
  })

  const B = activeBands.length
  const M = months.length

  const parkSets = HAZARDS.map(() => Array.from({ length: B }, () => Array.from({ length: M }, () => new Set<string>())))
  const alertCounts = HAZARDS.map(() => Array.from({ length: B }, () => new Array<number>(M).fill(0)))
  const monthlyTotals = HAZARDS.map(() => new Array<number>(M).fill(0))
  const totalAlerts = new Array<number>(HAZARDS.length).fill(0)

  for (const r of records) {
    const p = parkById.get(r.parkId)
    if (!p) continue
    const bi = bandForPark.get(p.code)
    if (bi === undefined) continue
    const day = postedDay(r.firstSeenAt, firstNpsDay(r))
    if (day < RECORD_START_DAY) continue
    const mi = monthIdx.get(day.slice(0, 7))
    if (mi === undefined) continue

    const text = r.versions.map((v) => `${v.title}\n${v.description}`).join('\n')
    for (let k = 0; k < HAZARDS.length; k++) {
      if (!HAZARDS[k].pattern.test(text)) continue
      parkSets[k][bi][mi].add(p.code)
      alertCounts[k][bi][mi]++
      monthlyTotals[k][mi]++
      totalAlerts[k]++
    }
  }

  let maxGlobalPrevalence = 0
  const panels: LatHazardPanel[] = HAZARDS.map((h, k) => {
    let maxPrev = 0
    const parkCounts = parkSets[k].map((row) => row.map((s) => s.size))
    const prevalence = parkCounts.map((row, bi) => {
      const denom = Math.max(1, activeBands[bi].parkCount)
      return row.map((cnt) => {
        const prev = cnt / denom
        if (prev > maxPrev) maxPrev = prev
        if (prev > maxGlobalPrevalence) maxGlobalPrevalence = prev
        return prev
      })
    })
    return {
      label: h.label,
      search: h.search,
      totalAlerts: totalAlerts[k],
      peakMonth: circularPeakMonth(monthlyTotals[k]),
      parkCounts,
      alertCounts: alertCounts[k],
      prevalence,
      maxPrevalence: maxPrev,
    }
  })
    .filter((p) => p.totalAlerts > 0)
    .sort((a, b) => b.totalAlerts - a.totalAlerts || a.label.localeCompare(b.label))

  return {
    months,
    bands: activeBands,
    panels,
    maxGlobalPrevalence,
    parksMapped,
  }
}

/**
 * Lightweight variant that derives Latitude × Month prevalence directly from
 * cached `hazardGeo` (zero extra DB rows or cache serialization overhead).
 */
export function computeLatSeasonalityFromHazardGeo(
  hazardGeo: {
    months: string[]
    rows: { label: string; search: string; totalAlerts: number; byMonth: number[]; parks: { code: string; byMonth: number[] }[] }[]
  },
  allParkCodes: string[],
  latByCode: Map<string, number>
): LatSeasonalityData {
  const parksInBand = new Map<string, Set<string>>()
  const bandForPark = new Map<string, number>()

  let parksMapped = 0
  for (const code of new Set(allParkCodes)) {
    const lat = latByCode.get(code)
    if (lat === undefined || !Number.isFinite(lat)) continue
    const b = LAT_BANDS.find((band) => lat >= band.minLat && lat < band.maxLat)
    if (!b) continue
    parksMapped++
    let set = parksInBand.get(b.key)
    if (!set) {
      set = new Set()
      parksInBand.set(b.key, set)
    }
    set.add(code)
  }

  const activeBands: LatBandMeta[] = LAT_BANDS.filter((b) => (parksInBand.get(b.key)?.size ?? 0) > 0).map((b) => ({
    ...b,
    parkCount: parksInBand.get(b.key)!.size,
  }))
  activeBands.forEach((b, bi) => {
    for (const code of parksInBand.get(b.key) ?? []) bandForPark.set(code, bi)
  })

  const B = activeBands.length
  const M = hazardGeo.months.length
  let maxGlobalPrevalence = 0

  const panels: LatHazardPanel[] = hazardGeo.rows
    .map((row) => {
      const parkSets = Array.from({ length: B }, () => Array.from({ length: M }, () => new Set<string>()))
      const alertCounts = Array.from({ length: B }, () => new Array<number>(M).fill(0))
      for (const p of row.parks) {
        const bi = bandForPark.get(p.code)
        if (bi === undefined) continue
        for (let mi = 0; mi < M; mi++) {
          const v = p.byMonth[mi] ?? 0
          if (v <= 0) continue
          parkSets[bi][mi].add(p.code)
          alertCounts[bi][mi] += v
        }
      }
      let maxPrev = 0
      const parkCounts = parkSets.map((r) => r.map((s) => s.size))
      const prevalence = parkCounts.map((r, bi) => {
        const denom = Math.max(1, activeBands[bi].parkCount)
        return r.map((cnt) => {
          const prev = cnt / denom
          if (prev > maxPrev) maxPrev = prev
          if (prev > maxGlobalPrevalence) maxGlobalPrevalence = prev
          return prev
        })
      })
      return {
        label: row.label,
        search: row.search,
        totalAlerts: row.totalAlerts,
        peakMonth: circularPeakMonth(row.byMonth),
        parkCounts,
        alertCounts,
        prevalence,
        maxPrevalence: maxPrev,
      }
    })
    .filter((p) => p.totalAlerts > 0)
    .sort((a, b) => b.totalAlerts - a.totalAlerts || a.label.localeCompare(b.label))

  return {
    months: hazardGeo.months,
    bands: activeBands,
    panels,
    maxGlobalPrevalence,
    parksMapped,
  }
}

// ---------------------------------------------------------------------------
// 7. Volatile "Status-Board" Alerts (for Trends Seismograph Gallery)
// ---------------------------------------------------------------------------

export interface VolatileTick {
  n: number
  at: string
  category: CategoryKey
  catChanged: boolean
  /** Approximate word delta length (title + description diff proxy without full LCS). */
  wordDelta: number
  title: string
}

export interface VolatileAlertItem {
  parkCode: string
  parkName: string
  npsAlertId: string
  title: string
  isActive: boolean
  firstSeenAt: string
  latestSeenAt: string
  versionCount: number
  categoryChanges: number
  ticks: VolatileTick[]
}

function quickWordDelta(prev: string, next: string): number {
  if (prev === next) return 0
  const a = new Map<string, number>()
  const b = new Map<string, number>()
  for (const w of prev.toLowerCase().match(/[a-z0-9]+/g) ?? []) a.set(w, (a.get(w) ?? 0) + 1)
  for (const w of next.toLowerCase().match(/[a-z0-9]+/g) ?? []) b.set(w, (b.get(w) ?? 0) + 1)
  let delta = 0
  const keys = new Set([...a.keys(), ...b.keys()])
  for (const k of keys) delta += Math.abs((a.get(k) ?? 0) - (b.get(k) ?? 0))
  return delta
}

/**
 * Extracts the top `limit` most-edited alerts with lightweight per-version
 * category ticks so `/trends` can render a shared-axis status-board gallery.
 */
export function extractVolatileAlerts(
  records: AlertRecord[],
  parkById: Map<string, ParkLookupEntry>,
  limit = 8
): VolatileAlertItem[] {
  const candidates = records
    .filter((r) => r.versions.length >= 2)
    .sort((a, b) => b.versions.length - a.versions.length || b.current.seenAt.localeCompare(a.current.seenAt))
    .slice(0, limit)

  return candidates.map((r) => {
    const park = parkById.get(r.parkId)
    const oldestFirst = [...r.versions].reverse()
    let categoryChanges = 0
    const ticks: VolatileTick[] = oldestFirst.map((v, i) => {
      const prev = i > 0 ? oldestFirst[i - 1] : null
      const cat = categoryKey(v.category)
      const prevCat = prev ? categoryKey(prev.category) : cat
      const catChanged = prev !== null && prevCat !== cat
      if (catChanged) categoryChanges++
      const wordDelta = prev
        ? quickWordDelta(`${prev.title} ${prev.description}`, `${v.title} ${v.description}`)
        : 0
      return {
        n: i + 1,
        at: v.seenAt,
        category: cat,
        catChanged,
        wordDelta,
        title: v.title,
      }
    })
    return {
      parkCode: park?.code ?? '',
      parkName: park?.name ?? 'Unknown park',
      npsAlertId: r.npsAlertId,
      title: r.current.title,
      isActive: r.isActive,
      firstSeenAt: r.firstSeenAt,
      latestSeenAt: r.current.seenAt,
      versionCount: r.versions.length,
      categoryChanges,
      ticks,
    }
  }).filter((x) => x.parkCode !== '')
}

// ---------------------------------------------------------------------------
// 8. Category-Segmented Timeline Bars (for ParkTimeline upgrade)
// ---------------------------------------------------------------------------

export interface TimelineSegment {
  startMs: number
  endMs: number
  category: CategoryKey
}

/**
 * Splits an alert's lifespan bar into contiguous segments whenever its NPS
 * category changed mid-lifespan (e.g. Caution → Park Closure → Caution).
 */
export function segmentSpanByCategory(versions: AlertVersion[], span: Span): TimelineSegment[] {
  const startMs = Date.parse(span.start)
  const endMs = Math.max(startMs, Date.parse(span.end))
  if (versions.length === 0) return [{ startMs, endMs, category: 'other' }]

  const oldestFirst = [...versions].reverse()
  const segments: TimelineSegment[] = []

  for (let i = 0; i < oldestFirst.length; i++) {
    const segStart = i === 0 ? startMs : Math.max(startMs, Math.min(endMs, Date.parse(oldestFirst[i].seenAt)))
    const cat = categoryKey(oldestFirst[i].category)
    const prev = segments[segments.length - 1]
    if (!prev) {
      segments.push({ startMs: segStart, endMs, category: cat })
    } else if (prev.category !== cat) {
      prev.endMs = Math.max(prev.startMs, segStart)
      segments.push({ startMs: segStart, endMs, category: cat })
    }
  }
  if (segments.length > 0) {
    segments[segments.length - 1].endMs = endMs
  }
  return segments
}

// ---------------------------------------------------------------------------
// 9. Honest Daily New-Alerts Flow (Replaces Fake Era-1 Live Stock)
// ---------------------------------------------------------------------------

export interface PostedDay {
  day: string
  closure: number
  danger: number
  caution: number
  info: number
  total: number
}

export interface PostedSeries {
  startDay: string
  endDay: string
  days: PostedDay[]
  totalPosted: number
  preRecordCount: number
  exactRemovedCount: number
  parksHit: number
  byCategory: Record<MainCategory, number>
}

/**
 * Counts distinct new alerts posted each day since RECORD_START_DAY, stacked
 * by category. Unlike reconstructed Era-1 "active stock", this relies solely
 * on observed posting dates and never guesses unknown Era-1 removal times.
 */
export function computePostedSeries(alerts: StockAlertInput[], now: string): PostedSeries {
  const endDay = dayKey(now)
  const startDay = RECORD_START_DAY <= endDay ? RECORD_START_DAY : endDay
  const calendar = daysBetween(startDay, endDay)
  const byDay = new Map<string, PostedDay>(
    calendar.map((day) => [day, { day, closure: 0, danger: 0, caution: 0, info: 0, total: 0 }])
  )
  const byCategory: Record<MainCategory, number> = { closure: 0, danger: 0, caution: 0, info: 0 }
  const parks = new Set<string>()
  let totalPosted = 0
  let preRecordCount = 0
  let exactRemovedCount = 0

  for (const a of alerts) {
    if (!a.isActive && a.removedAt) exactRemovedCount++
    const pDay = postedDay(a.firstSeenAt, a.firstNpsDate)
    if (pDay < startDay) {
      preRecordCount++
      continue
    }
    const bucket = byDay.get(pDay)
    if (!bucket) continue
    const cat = categoryKey(a.category)
    if (cat === 'other') continue
    bucket[cat]++
    bucket.total++
    byCategory[cat]++
    totalPosted++
    parks.add(a.parkCode)
  }

  return {
    startDay,
    endDay,
    days: calendar.map((d) => byDay.get(d)!),
    totalPosted,
    preRecordCount,
    exactRemovedCount,
    parksHit: parks.size,
    byCategory,
  }
}

/**
 * Kaplan–Meier curves restricted strictly to alerts with observed lifespans:
 * either still active now (right-censored) or removed with an exact Era-2
 * `removedAt` timestamp. Unedited Era-1 alerts without removal timestamps are
 * excluded rather than miscounted as lasting `<1d`.
 *
 * Alerts posted before removals were tracked are left out altogether: the only
 * ones with a known end are those that lasted into the tracked period, so
 * including them would make every category look longer-lived than it is.
 */
export function computeExactSurvivalCurves(alerts: StockAlertInput[], now: string): SurvivalSummary {
  const nowMs = Date.parse(now)
  const buckets: Record<MainCategory, Obs[]> = {
    closure: [],
    danger: [],
    caution: [],
    info: [],
  }

  let excludedLeftCensored = 0
  let exactRemovedCount = 0
  let unrecordedEndCount = 0
  let stillActiveCount = 0
  let maxDay = 1

  for (const a of alerts) {
    const cat = categoryKey(a.category)
    if (cat === 'other') continue
    if (postedBeforeRecord(a.firstSeenAt, a.firstNpsDate)) {
      excludedLeftCensored++
      continue
    }
    if (!a.isActive && !a.removedAt) {
      unrecordedEndCount++
      continue
    }
    if (Date.parse(a.firstSeenAt) < Date.parse(REMOVALS_TRACKED_SINCE)) continue
    const startMs = Date.parse(postedDay(a.firstSeenAt, a.firstNpsDate) + 'T12:00:00Z')
    const endMs = a.isActive ? nowMs : Date.parse(a.removedAt!)
    const event = !a.isActive
    if (event) exactRemovedCount++
    else stillActiveCount++
    const days = Math.max(0.5, (endMs - startMs) / DAY_MS)
    if (days > maxDay) maxDay = days
    buckets[cat].push({ days, event, exactEnd: event })
  }

  const curves: CategorySurvivalCurve[] = (CATEGORY_ORDER as MainCategory[]).map((category) => {
    const obs = buckets[category]
    const { points, medianDays } = fitKaplanMeier(obs)
    const events = obs.filter((o) => o.event).length
    return {
      category,
      n: obs.length,
      events,
      rightCensored: obs.length - events,
      exactRemoved: events,
      unrecordedRemoved: 0,
      medianDays,
      points,
    }
  })

  return {
    curves,
    totalObserved: curves.reduce((s, c) => s + c.n, 0),
    excludedLeftCensored,
    exactRemovedCount,
    unrecordedEndCount,
    stillActiveCount,
    maxDay: Math.ceil(maxDay),
  }
}

// ---------------------------------------------------------------------------
// 10. Linked Brushing Index (compact client cross-filter for /trends)
// ---------------------------------------------------------------------------

export const EXPLORER_CATS: readonly MainCategory[] = ['closure', 'danger', 'caution', 'info']

export interface PostedParkRef {
  code: string
  name: string
  x: number | null
  y: number | null
  states?: string
}

/**
 * Compact per-alert record sent to /trends for instant client-side brushing:
 * `[parkIdx, compactId, postedDay, catIdx (0..3), versionCount, title]`.
 */
export type PostedAlertTuple = [
  parkIdx: number,
  id: string,
  day: string,
  catIdx: number,
  versions: number,
  title: string,
]

export interface PostedExplorerData {
  parks: PostedParkRef[]
  items: PostedAlertTuple[]
}

export interface PostedExplorerFilter {
  from?: string | null
  to?: string | null
  cat?: MainCategory | null
  park?: string | null
}

export interface FilteredPostedAlert {
  parkCode: string
  parkName: string
  id: string
  day: string
  cat: MainCategory
  versions: number
  title: string
}

export interface FilteredPostedPark {
  parkIdx: number
  code: string
  name: string
  x: number | null
  y: number | null
  states?: string
  count: number
}

export interface PostedExplorerResult {
  items: FilteredPostedAlert[]
  byCategory: Record<MainCategory, number>
  parks: FilteredPostedPark[]
  total: number
  parkCount: number
}

/**
 * Filters compact posted-alert records by date range, category, and/or park
 * code, returning matching alerts plus category and per-park counts.
 */
export function filterPostedExplorer(
  data: PostedExplorerData,
  filter: PostedExplorerFilter
): PostedExplorerResult {
  const from = filter.from ?? null
  const to = filter.to ?? null
  const catFilter = filter.cat ?? null
  const parkFilter = filter.park ? filter.park.toLowerCase() : null

  const byCategory: Record<MainCategory, number> = { closure: 0, danger: 0, caution: 0, info: 0 }
  const parkCounts = new Map<number, number>()
  const items: FilteredPostedAlert[] = []

  for (const [parkIdx, id, day, catIdx, versions, title] of data.items) {
    if (from && day < from) continue
    if (to && day > to) continue
    const park = data.parks[parkIdx]
    if (!park) continue
    if (parkFilter && park.code !== parkFilter) continue
    const cat = EXPLORER_CATS[catIdx]
    if (!cat) continue
    byCategory[cat]++
    if (catFilter && cat !== catFilter) continue
    parkCounts.set(parkIdx, (parkCounts.get(parkIdx) ?? 0) + 1)
    items.push({
      parkCode: park.code,
      parkName: park.name,
      id,
      day,
      cat,
      versions,
      title,
    })
  }

  const parks: FilteredPostedPark[] = [...parkCounts.entries()]
    .map(([parkIdx, count]) => {
      const p = data.parks[parkIdx]
      return {
        parkIdx,
        code: p.code,
        name: p.name,
        x: p.x,
        y: p.y,
        ...(p.states ? { states: p.states } : {}),
        count,
      }
    })
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name))

  return {
    items,
    byCategory,
    parks,
    total: items.length,
    parkCount: parks.length,
  }
}
