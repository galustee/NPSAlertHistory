// Daily polling coverage loader and pure helpers.
// Combines GitHub Actions run history (data/collector-runs.json) with
// optional live poll_runs counts so every historical chart can honestly show
// sampling density alongside alert counts.

import rawCollectorRuns from '@/data/collector-runs.json'

export type CoverageEra = 'inferred' | 'github' | 'unlogged' | 'era2'

export interface DailyCoverage {
  day: string
  ok: number
  fail: number
  era: CoverageEra
}

export interface MonthlyCoverage {
  month: string
  days: number
  ok: number
  fail: number
  meanPerDay: number
  minPerDay: number
  maxPerDay: number
  era: CoverageEra
}

interface CollectorRunsJson {
  first: string
  last: string
  runs: Record<string, [number, number]>
}

const DEFAULT_RUNS = rawCollectorRuns as unknown as CollectorRunsJson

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

/**
 * Builds a continuous daily coverage series from `startDay` through `endDay`.
 * Days before GitHub's retention window are marked `inferred` (ok = 0); days
 * inside `runs.json` are `github`; days after are `unlogged` unless supplied
 * in `extraCounts`.
 */
export function dailyCoverageSeries(
  startDay: string,
  endDay: string,
  runsData: CollectorRunsJson = DEFAULT_RUNS,
  extraCounts?: Map<string, { ok: number; fail: number; era?: CoverageEra }>
): DailyCoverage[] {
  if (startDay > endDay) return []
  return daysBetween(startDay, endDay).map((day) => {
    const extra = extraCounts?.get(day)
    if (extra) {
      return { day, ok: extra.ok, fail: extra.fail, era: extra.era ?? 'era2' }
    }
    const pair = runsData.runs[day]
    if (pair) {
      return { day, ok: pair[0], fail: pair[1], era: 'github' }
    }
    if (day < runsData.first) {
      return { day, ok: 0, fail: 0, era: 'inferred' }
    }
    return { day, ok: 0, fail: 0, era: 'unlogged' }
  })
}

/**
 * Aggregates a daily coverage series by month so heatmaps and tooltips can
 * flag sparse polling periods (e.g., Sep–Dec 2026 averaging 2–6 polls/day vs.
 * 18–24 polls/day in Mar–Apr/Aug 2026).
 */
export function summarizeMonthlyCoverage(series: DailyCoverage[]): MonthlyCoverage[] {
  const byMonth = new Map<string, DailyCoverage[]>()
  for (const c of series) {
    const m = c.day.slice(0, 7)
    const list = byMonth.get(m)
    if (list) list.push(c)
    else byMonth.set(m, [c])
  }

  return [...byMonth.entries()].map(([month, cells]) => {
    const logged = cells.filter((c) => c.era === 'github' || c.era === 'era2')
    const ok = logged.reduce((s, c) => s + c.ok, 0)
    const fail = logged.reduce((s, c) => s + c.fail, 0)
    const counts = logged.map((c) => c.ok)
    const hasLogged = logged.length > 0
    const era: CoverageEra = cells.some((c) => c.era === 'era2')
      ? 'era2'
      : cells.some((c) => c.era === 'github')
        ? 'github'
        : cells.some((c) => c.era === 'inferred')
          ? 'inferred'
          : 'unlogged'
    return {
      month,
      days: cells.length,
      ok,
      fail,
      meanPerDay: hasLogged ? Math.round((ok / logged.length) * 10) / 10 : 0,
      minPerDay: hasLogged ? Math.min(...counts) : 0,
      maxPerDay: hasLogged ? Math.max(...counts) : 0,
      era,
    }
  })
}

export interface PollRunLike {
  started_at: string
  status: string
  era: string
  inferred?: boolean
}

/**
 * Aggregates live `poll_runs` rows into a JSON-serializable day map matching
 * `collector-runs.json` (Eastern time via `toDayKey`). Skips inferred rows,
 * in-progress runs, and skipped runs so only real completed poll attempts count.
 */
export function aggregatePollRunsByDay(
  rows: PollRunLike[],
  toDayKey: (iso: string) => string
): Record<string, { ok: number; fail: number; era: 'github' | 'era2' }> {
  const out: Record<string, { ok: number; fail: number; era: 'github' | 'era2' }> = {}
  for (const r of rows) {
    if (r.inferred) continue
    if (r.status !== 'ok' && r.status !== 'failed') continue
    const day = toDayKey(r.started_at)
    const entry = out[day] ?? { ok: 0, fail: 0, era: 'github' }
    if (r.status === 'ok') entry.ok++
    else entry.fail++
    if (r.era === 'era2') entry.era = 'era2'
    out[day] = entry
  }
  return out
}

