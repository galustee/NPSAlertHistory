// Second backup collector, run by the GitHub poll workflow when the site
// doesn't answer: the same poller, writing to Postgres directly. It does
// nothing if another collector succeeded recently, unless FORCE_POLL=1.
//
// Needs DATABASE_URL. NPS_API_KEY is optional (see TRIAL_KEY).
import { appendFileSync } from 'node:fs'
import { Pool } from 'pg'
import designations from '../park-designations-mapping.json'
import names from '../park-names-mapping.json'
import { fetchAllNpsAlerts } from '../lib/nps'
import { backupPoll, TRIAL_KEY } from '../lib/poll-backup'
import { pgPollStore } from '../lib/poll-store-pg'

async function main() {
  const { DATABASE_URL, NPS_API_KEY, FORCE_POLL, GITHUB_OUTPUT } = process.env
  if (!DATABASE_URL) throw new Error('DATABASE_URL is required')
  const pool = new Pool({ connectionString: DATABASE_URL, max: 1 })
  try {
    const { rows } = await pool.query(`select max(started_at) as at from poll_runs where status = 'ok'`)
    const result = await backupPoll({
      store: pgPollStore(pool),
      lastOkAt: rows[0].at ? rows[0].at.toISOString() : null,
      fetchFeed: () => fetchAllNpsAlerts(NPS_API_KEY || TRIAL_KEY),
      parkName: (code) => ({
        name: (names as Record<string, string>)[code] || code,
        designation: (designations as Record<string, string>)[code] || null,
      }),
      trigger: 'github_direct',
      force: FORCE_POLL === '1',
    })
    console.log(JSON.stringify(result))
    if (GITHUB_OUTPUT) appendFileSync(GITHUB_OUTPUT, `collected=${result.status !== 'failed'}\n`)
    if (result.status === 'failed') process.exitCode = 1
  } finally {
    await pool.end()
  }
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err)
  process.exitCode = 1
})
