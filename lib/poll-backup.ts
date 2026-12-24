import { runPoll, type PollResult, type PollStore } from './poller'
import type { NPSAlert } from './nps'

/** The regular poll runs every 15 minutes, so an older last success means one was missed. */
export const BACKUP_AFTER_MINUTES = 20

/**
 * NPS's shared trial key, used only until a real NPS_API_KEY is configured. It
 * allows 50 requests a day per address, and one poll takes two.
 */
export const TRIAL_KEY = 'DEMO_KEY'

export type BackupResult = PollResult | { status: 'not_needed'; ageMinutes: number }

/** Poll only when the regular collector has stopped succeeding (or when forced, for a test). */
export async function backupPoll(opts: {
  store: PollStore
  lastOkAt: string | null
  fetchFeed: () => Promise<{ alerts: NPSAlert[]; total: number }>
  parkName?: (code: string) => { name: string; designation: string | null }
  trigger: string
  force?: boolean
  now?: number
}): Promise<BackupResult> {
  const age = opts.lastOkAt ? ((opts.now ?? Date.now()) - Date.parse(opts.lastOkAt)) / 60_000 : Infinity
  if (!opts.force && age < BACKUP_AFTER_MINUTES) return { status: 'not_needed', ageMinutes: Math.round(age) }
  return runPoll(
    opts.store,
    opts.fetchFeed,
    // Parks are seeded, so a park new to the database is rare; it is stored under its code.
    (code) => ({ park_code: code, ...(opts.parkName?.(code) ?? { name: code, designation: null }) }),
    opts.trigger
  )
}
