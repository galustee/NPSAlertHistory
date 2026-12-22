// The whole record, held in memory and shared by every page.
//
// Supabase's free plan allows 5 GB of egress a month and crawlers request
// thousands of different pages a day, so page views must not cause database
// reads. Only this module reads alert rows for pages, in two parts:
//
//   finished days  every version row up to last midnight UTC, one cache entry
//                  per month, read once a day (about 1.5 MB on the wire)
//   live           rows since then, plus which alerts are active or were
//                  recently removed, read every five minutes (about 30 KB)
//
// Entries are split by month because Vercel's data cache silently refuses
// anything over 2 MB.

import { unstable_cache } from 'next/cache'
import type { AlertRow, ParkRow } from '@/lib/alert-rows'
import {
  archiveCutoff,
  daysBefore,
  finishedRanges,
  mergeArchive,
  type LivePart,
  type RowRange,
  type StoredRow,
} from '@/lib/archive-merge'
import { ALERT_ROWS, ERA2 } from '@/lib/data-model'
import { fetchAllRows } from '@/lib/supabase-paging'

export interface Archive {
  rows: AlertRow[]
  parks: ParkRow[]
}

const LIVE_SECONDS = 300
/** How long one server instance reuses its copy before checking the cache again. */
const MEMORY_MS = 60_000
/** Removals are dated to the first missed poll, so look back past the cutoff. */
const REMOVED_LOOKBACK_DAYS = 3

const LEGACY_COLUMNS =
  'id, park_id, nps_alert_id, title, description, category, url, last_updated_by_nps, fetched_at'
const STORED_COLUMNS = (ERA2 ? `${LEGACY_COLUMNS}, removed_at` : LEGACY_COLUMNS) as typeof LEGACY_COLUMNS
const PARK_COLUMNS = 'id, park_code, name, designation'

async function db() {
  const { supabase } = await import('@/lib/supabase')
  return supabase
}

async function readRows(from: string | null, to: string | null): Promise<StoredRow[]> {
  const supabase = await db()
  return fetchAllRows<StoredRow>((first, last) => {
    let q = supabase.from(ALERT_ROWS).select(STORED_COLUMNS)
    if (from) q = q.gte('fetched_at', from)
    if (to) q = q.lt('fetched_at', to)
    return q.order('fetched_at').order('id').range(first, last)
  })
}

// The cutoff is part of both keys below, so each entry is read once a day and
// never served from an earlier day.
const readFinished = unstable_cache(
  async (_cutoff: string, range: RowRange) => readRows(range.from, range.to),
  ['archive-finished'],
  { revalidate: 2 * 86_400, tags: ['alerts'] }
)

const readParks = unstable_cache(
  // eslint-disable-next-line @typescript-eslint/no-unused-vars -- part of the cache key
  async (_cutoff: string): Promise<ParkRow[]> => {
    const supabase = await db()
    return fetchAllRows<ParkRow>((first, last) =>
      supabase.from('parks').select(PARK_COLUMNS).order('name').order('id').range(first, last)
    )
  },
  ['archive-parks'],
  { revalidate: 2 * 86_400, tags: ['alerts'] }
)

const readLive = unstable_cache(
  async (cutoff: string): Promise<LivePart> => {
    const supabase = await db()
    const [rows, active, removed, parks] = await Promise.all([
      readRows(cutoff, null),
      fetchAllRows<{ id: string }>((first, last) =>
        supabase.from(ALERT_ROWS).select('id').eq('is_active', true).order('id').range(first, last)
      ),
      ERA2
        ? fetchAllRows<{ id: string; removed_at: string }>((first, last) =>
            supabase
              .from(ALERT_ROWS)
              .select('id, removed_at')
              .gte('removed_at', daysBefore(cutoff, REMOVED_LOOKBACK_DAYS))
              .order('id')
              .range(first, last)
          )
        : [],
      fetchAllRows<ParkRow>((first, last) =>
        supabase
          .from('parks')
          .select(PARK_COLUMNS)
          .gte('created_at', daysBefore(cutoff, 1))
          .order('id')
          .range(first, last)
      ),
    ])
    return {
      rows,
      activeIds: active.map((r) => r.id),
      removed: removed.map((r) => [r.id, r.removed_at]),
      parks,
    }
  },
  ['archive-live'],
  { revalidate: LIVE_SECONDS, tags: ['alerts'] }
)

let finishedCopy: { cutoff: string; parts: Promise<[StoredRow[][], ParkRow[]]> } | null = null
let current: { version: string; archive: Archive } | null = null
let loading: { at: number; result: Promise<Archive> } | null = null

function finishedDays(cutoff: string) {
  if (finishedCopy?.cutoff === cutoff) return finishedCopy.parts
  const parts = Promise.all([
    Promise.all(finishedRanges(cutoff).map((range) => readFinished(cutoff, range))),
    readParks(cutoff),
  ])
  finishedCopy = { cutoff, parts }
  parts.catch(() => {
    if (finishedCopy?.parts === parts) finishedCopy = null
  })
  return parts
}

async function load(): Promise<Archive> {
  const cutoff = archiveCutoff(new Date())
  const [[finished, parks], live] = await Promise.all([finishedDays(cutoff), readLive(cutoff)])
  const version = cutoff + JSON.stringify(live)
  if (current?.version !== version) current = { version, archive: mergeArchive(finished, parks, live) }
  return current.archive
}

/** The record as of the last few minutes. The same object is returned until something changes. */
export function getArchive(): Promise<Archive> {
  if (loading && Date.now() - loading.at < MEMORY_MS) return loading.result
  const result = load()
  const entry = { at: Date.now(), result }
  loading = entry
  result.catch(() => {
    if (loading === entry) loading = null
  })
  return result
}
