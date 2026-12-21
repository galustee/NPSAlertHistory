// Pure helpers for time-based views: alert lifespans, what was in effect on
// a date, and weekly counts. No I/O, so they can be unit tested.

import type { AlertRecord, AlertVersion } from '@/lib/alert-history'
import { dayKey, npsDateIso } from '@/lib/time'

/**
 * Collection began on this day (US Eastern; the first capture was 11:54 PM).
 * Anything live then has an unknown real start.
 */
export const RECORD_START_DAY = '2026-01-02'

/** NPS date of the earliest recorded version, as YYYY-MM-DD. */
export function firstNpsDay(a: AlertRecord): string | null {
  const v = a.versions[a.versions.length - 1]
  return v?.npsDate ? npsDateIso(v.npsDate) : null
}

/**
 * The day an alert was posted, as best the record shows: the NPS date of its
 * earliest recorded version when that is no later than first capture (late
 * captures were common while the collector ran rarely), otherwise the day of
 * first capture.
 */
export function postedDay(firstSeenAt: string, firstNpsDate: string | null): string {
  const seen = dayKey(firstSeenAt)
  return firstNpsDate && firstNpsDate <= seen ? firstNpsDate : seen
}

/** Posted before the record began, so its real start is unknown. */
export function postedBeforeRecord(firstSeenAt: string, firstNpsDate: string | null): boolean {
  return postedDay(firstSeenAt, firstNpsDate) < RECORD_START_DAY
}

export interface Span {
  start: string
  /** Last moment the alert is known to have been posted. */
  end: string
  /** Still posted now. */
  ongoing: boolean
  /** The end is an exact removal time (era 2). False means it was taken down some time after `end`. */
  endKnown: boolean
  /** Already live when collection began. */
  startCensored: boolean
}

export function alertSpan(a: AlertRecord, now: string): Span {
  const startCensored = postedBeforeRecord(a.firstSeenAt, firstNpsDay(a))
  if (a.isActive) return { start: a.firstSeenAt, end: now, ongoing: true, endKnown: true, startCensored }
  if (a.removedAt) return { start: a.firstSeenAt, end: a.removedAt, ongoing: false, endKnown: true, startCensored }
  return { start: a.firstSeenAt, end: a.current.seenAt, ongoing: false, endKnown: false, startCensored }
}

/**
 * How long an alert was posted, for labels. With no observed removal the span
 * only runs to the last recorded change, so it is a minimum: "12d+", or "?"
 * when a single sighting is all there is.
 */
export function durationLabel(days: number, endKnown: boolean): string {
  if (endKnown) return `${days}d`
  return days > 0 ? `${days}d+` : '?'
}

/** The wording that stood at the end of `day` (US Eastern), or null if the alert was not seen yet. */
export function wordingOn(a: AlertRecord, day: string): AlertVersion | null {
  // versions are newest first
  return a.versions.find((v) => dayKey(v.seenAt) <= day) ?? null
}

export interface InEffect {
  alert: AlertRecord
  wording: AlertVersion
  /** True when Landlog has evidence the alert was still posted at the start of the window. */
  certain: boolean
}

/**
 * Alerts posted at some point during [from, to] (calendar days, US Eastern).
 * An era 1 alert whose removal time is unknown is "possible" for days after
 * its last evidence.
 */
export function inEffectDuring(records: AlertRecord[], from: string, to: string, now: string): InEffect[] {
  const out: InEffect[] = []
  for (const a of records) {
    const span = alertSpan(a, now)
    if (dayKey(span.start) > to) continue
    const endDay = dayKey(span.end)
    const wording = wordingOn(a, to)
    if (!wording) continue
    if (span.ongoing || span.endKnown) {
      if (endDay < from) continue
      out.push({ alert: a, wording, certain: true })
    } else {
      out.push({ alert: a, wording, certain: endDay >= from })
    }
  }
  return out
}

/** Monday (YYYY-MM-DD) of the week containing a day key. */
export function weekOf(day: string): string {
  const d = new Date(day + 'T12:00:00Z')
  const dow = (d.getUTCDay() + 6) % 7
  d.setUTCDate(d.getUTCDate() - dow)
  return d.toISOString().slice(0, 10)
}

/** Every Monday from the week of `from` through the week of `to`. */
export function weeksBetween(from: string, to: string): string[] {
  const out: string[] = []
  const d = new Date(weekOf(from) + 'T12:00:00Z')
  const end = weekOf(to)
  for (;;) {
    const w = d.toISOString().slice(0, 10)
    if (w > end) break
    out.push(w)
    d.setUTCDate(d.getUTCDate() + 7)
  }
  return out
}

export function shiftYears(day: string, years: number): string {
  const [y, m, d] = day.split('-').map(Number)
  const t = new Date(Date.UTC(y + years, m - 1, d, 12))
  // Feb 29 in a non-leap year rolls to Mar 1; pin it to Feb 28.
  if (t.getUTCMonth() !== m - 1) t.setUTCDate(0)
  return t.toISOString().slice(0, 10)
}

export function isValidDay(day: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return false
  const t = new Date(day + 'T12:00:00Z')
  return !Number.isNaN(t.getTime()) && t.toISOString().slice(0, 10) === day
}

/** Every month from `from` to `to` inclusive, as YYYY-MM. */
export function monthsBetween(from: string, to: string): string[] {
  const out: string[] = []
  let [y, m] = from.split('-').map(Number)
  const [ty, tm] = to.split('-').map(Number)
  while (y < ty || (y === ty && m <= tm)) {
    out.push(`${y}-${String(m).padStart(2, '0')}`)
    m++
    if (m > 12) {
      m = 1
      y++
    }
  }
  return out
}
