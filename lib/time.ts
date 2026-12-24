// Formatting for the two kinds of time Landlog shows.
//
// NPS dates (lastIndexedDate) are calendar dates with no time of day. The
// database stores them as midnight UTC, so they are always formatted in UTC
// and never with a time.
//
// Observed instants (when our poller saw something) are real moments, shown
// in the park's time zone when known, otherwise US Eastern, with the zone name.

export const DEFAULT_TIME_ZONE = 'America/New_York'

// Building an Intl.DateTimeFormat costs far more than using one, and pages
// format thousands of dates. Rebuilding one per call was most of the site's CPU
// time, so each distinct formatter is built once and kept.
const formatters = new Map<string, Intl.DateTimeFormat>()

function formatter(locale: string, options: Intl.DateTimeFormatOptions): Intl.DateTimeFormat {
  const key = locale + JSON.stringify(options)
  let f = formatters.get(key)
  if (!f) formatters.set(key, (f = new Intl.DateTimeFormat(locale, options)))
  return f
}

const dayKeyFormatters = new Map<string, Intl.DateTimeFormat>()

/** "Mar 4, 2026" for an NPS date, read as a calendar date in UTC. */
export function formatNpsDate(value: string | Date): string {
  const d = typeof value === 'string' ? parseNpsDate(value) : value
  return formatter('en-US', {
    timeZone: 'UTC',
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  }).format(d)
}

/** "2026-03-04" for an NPS date, suitable for <time dateTime>. */
export function npsDateIso(value: string): string {
  return parseNpsDate(value).toISOString().slice(0, 10)
}

function parseNpsDate(value: string): Date {
  // Date-only strings parse as UTC; "2026-03-04T00:00:00" (no zone) would
  // otherwise parse as local time, so pin it to UTC.
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return new Date(value + 'T00:00:00Z')
  if (/^\d{4}-\d{2}-\d{2}T[\d:.]+$/.test(value)) return new Date(value + 'Z')
  return new Date(value)
}

/** "Mar 4, 2026, 2:15 PM EST" for an observed instant. */
export function formatInstant(value: string | Date, timeZone = DEFAULT_TIME_ZONE): string {
  const d = typeof value === 'string' ? new Date(value) : value
  return formatter('en-US', {
    timeZone,
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    timeZoneName: 'short',
  }).format(d)
}

/** "Mar 4, 2026" for the calendar day of an observed instant. */
export function formatInstantDay(value: string | Date, timeZone = DEFAULT_TIME_ZONE): string {
  const d = typeof value === 'string' ? new Date(value) : value
  return formatter('en-US', { timeZone, month: 'short', day: 'numeric', year: 'numeric' }).format(d)
}

/** "2:15 PM" for an observed instant, for rows already grouped by day. */
export function formatClock(value: string | Date, timeZone = DEFAULT_TIME_ZONE): string {
  const d = typeof value === 'string' ? new Date(value) : value
  return formatter('en-US', { timeZone, hour: 'numeric', minute: '2-digit' }).format(d)
}

/** Short zone label such as "EST" or "MDT" at the given instant. */
export function zoneLabel(value: string | Date, timeZone = DEFAULT_TIME_ZONE): string {
  const d = typeof value === 'string' ? new Date(value) : value
  const part = formatter('en-US', { timeZone, timeZoneName: 'short' })
    .formatToParts(d)
    .find((p) => p.type === 'timeZoneName')
  return part?.value ?? ''
}

/** Calendar day key ("2026-03-04") of an instant in a time zone. */
export function dayKey(value: string | Date, timeZone = DEFAULT_TIME_ZONE): string {
  const d = typeof value === 'string' ? new Date(value) : value
  let f = dayKeyFormatters.get(timeZone)
  if (!f) {
    f = new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' })
    dayKeyFormatters.set(timeZone, f)
  }
  return f.format(d)
}

/** "Saturday, December 13, 2026" for a day key. */
export function formatDayKey(key: string): string {
  return formatter('en-US', {
    timeZone: 'UTC',
    weekday: 'long',
    month: 'long',
    day: 'numeric',
    year: 'numeric',
  }).format(new Date(key + 'T12:00:00Z'))
}
