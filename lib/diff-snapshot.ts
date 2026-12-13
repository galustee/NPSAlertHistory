import { contentHash, npsDate } from './alert-hash'
import type { NPSAlert } from './nps'

/** What the database knows about one alert, as read before a poll. */
export interface KnownAlert {
  alert_id: string
  park_code: string
  nps_alert_id: string
  is_current: boolean
  /** Start of the first successful poll that did not see this alert, or null. */
  missed_at: string | null
  content_hash: string
}

export interface VersionInput {
  content_hash: string
  title: string
  description: string
  category: string
  url: string
  nps_date: string | null
  raw: NPSAlert
}

export interface PollDiff {
  appeared: Array<{ park_code: string; nps_alert_id: string; version: VersionInput }>
  edited: Array<{ alert_id: string; version: VersionInput }>
  reappeared: Array<{ alert_id: string; version: VersionInput | null }>
  /** Current alerts present with unchanged wording. */
  seen: Array<{ alert_id: string; nps_date: string | null }>
  /** Current alerts absent for the first time: removal is pending. */
  missed: string[]
  /** Current alerts absent for a second consecutive successful poll. */
  removed: string[]
  /** True when the feed looked too short to trust absences. */
  removals_skipped: boolean
  /** Duplicate (park, id) pairs in the feed, ignored after the first. */
  duplicates: number
}

export interface DiffOptions {
  /** Size of the previous successful feed, for the short-feed guard. */
  previousFeedSize: number | null
  /** Skip removals when the feed is under this share of the previous one. */
  minFeedRatio?: number
}

export const alertKey = (parkCode: string, npsAlertId: string) => `${parkCode}:${npsAlertId}`

function toVersion(a: NPSAlert): VersionInput {
  return {
    content_hash: contentHash(a),
    title: a.title ?? '',
    description: a.description ?? '',
    category: a.category ?? '',
    url: a.url ?? '',
    nps_date: npsDate(a.lastIndexedDate),
    raw: a,
  }
}

/**
 * Compare the last known state with a complete NPS feed and describe what
 * changed. Pure: no I/O, no clock. The caller applies the result atomically.
 */
export function diffSnapshot(known: KnownAlert[], feed: NPSAlert[], opts: DiffOptions): PollDiff {
  const minRatio = opts.minFeedRatio ?? 0.8
  const diff: PollDiff = {
    appeared: [], edited: [], reappeared: [], seen: [], missed: [], removed: [],
    removals_skipped: false, duplicates: 0,
  }

  const knownByKey = new Map(known.map(k => [alertKey(k.park_code, k.nps_alert_id), k]))
  const present = new Set<string>()

  for (const a of feed) {
    const key = alertKey(a.parkCode, a.id)
    if (present.has(key)) {
      diff.duplicates++
      continue
    }
    present.add(key)

    const prev = knownByKey.get(key)
    const version = toVersion(a)
    if (!prev) {
      diff.appeared.push({ park_code: a.parkCode, nps_alert_id: a.id, version })
    } else if (!prev.is_current) {
      diff.reappeared.push({
        alert_id: prev.alert_id,
        version: version.content_hash === prev.content_hash ? null : version,
      })
    } else if (version.content_hash !== prev.content_hash) {
      diff.edited.push({ alert_id: prev.alert_id, version })
    } else {
      diff.seen.push({ alert_id: prev.alert_id, nps_date: version.nps_date })
    }
  }

  diff.removals_skipped =
    opts.previousFeedSize !== null && present.size < opts.previousFeedSize * minRatio

  if (!diff.removals_skipped) {
    for (const k of known) {
      if (!k.is_current || present.has(alertKey(k.park_code, k.nps_alert_id))) continue
      if (k.missed_at) diff.removed.push(k.alert_id)
      else diff.missed.push(k.alert_id)
    }
  }

  return diff
}
