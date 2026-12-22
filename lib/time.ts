// Formatting for the two kinds of time Landlog shows.
//
// NPS dates (lastIndexedDate) are calendar dates with no time of day. The
// database stores them as midnight UTC, so they are always formatted in UTC
// and never with a time.
//
// Observed instants (when our poller saw something) are real moments, shown
// in the park's time zone when known, otherwise US Eastern, with the zone name.

export const DEFAULT_TIME_ZONE = 'America/New_York'

/** "Mar 4, 2026" for an NPS date, read as a calendar date in UTC. */
export function formatNpsDate(value: string | Date): string {
  const d = typeof value === 'string' ? parseNpsDate(value) : value
  return d.toLocaleDateString('en-US', {
    timeZone: 'UTC',
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  })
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
  return d.toLocaleString('en-US', {
    timeZone,
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    timeZoneName: 'short',
  })
}

/** "Mar 4, 2026" for the calendar day of an observed instant. */
export function formatInstantDay(value: string | Date, timeZone = DEFAULT_TIME_ZONE): string {
  const d = typeof value === 'string' ? new Date(value) : value
  return d.toLocaleDateString('en-US', { timeZone, month: 'short', day: 'numeric', year: 'numeric' })
}

/** "Mar 4" for a day in the current year, "Mar 4, 2026" for any other. */
export function formatShortDay(value: string | Date, timeZone = DEFAULT_TIME_ZONE): string {
  const full = formatInstantDay(value, timeZone)
  const suffix = `, ${dayKey(new Date(), timeZone).slice(0, 4)}`
  return full.endsWith(suffix) ? full.slice(0, -suffix.length) : full
}

/** "2:15 PM" for an observed instant, for rows already grouped by day. */
export function formatClock(value: string | Date, timeZone = DEFAULT_TIME_ZONE): string {
  const d = typeof value === 'string' ? new Date(value) : value
  return d.toLocaleTimeString('en-US', { timeZone, hour: 'numeric', minute: '2-digit' })
}

/** Short zone label such as "EST" or "MDT" at the given instant. */
export function zoneLabel(value: string | Date, timeZone = DEFAULT_TIME_ZONE): string {
  const d = typeof value === 'string' ? new Date(value) : value
  const part = new Intl.DateTimeFormat('en-US', { timeZone, timeZoneName: 'short' })
    .formatToParts(d)
    .find((p) => p.type === 'timeZoneName')
  return part?.value ?? ''
}

/** Calendar day key ("2026-03-04") of an instant in a time zone. */
export function dayKey(value: string | Date, timeZone = DEFAULT_TIME_ZONE): string {
  const d = typeof value === 'string' ? new Date(value) : value
  return new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(d)
}

/** "Saturday, December 13, 2026" for a day key. */
export function formatDayKey(key: string): string {
  return new Date(key + 'T12:00:00Z').toLocaleDateString('en-US', {
    timeZone: 'UTC',
    weekday: 'long',
    month: 'long',
    day: 'numeric',
    year: 'numeric',
  })
}
