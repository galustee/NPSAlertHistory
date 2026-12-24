// Poll NPS without going through the website: same poller, writing to Postgres
// directly. The GitHub workflow uses it when the site doesn't answer, so a
// paused or broken deployment doesn't stop the record.
//
// Needs DATABASE_URL and NPS_API_KEY.
import { Pool } from 'pg'
import designations from '../park-designations-mapping.json'
import names from '../park-names-mapping.json'
import { fetchAllNpsAlerts } from '../lib/nps'
import { pgPollStore } from '../lib/poll-store-pg'
import { runPoll } from '../lib/poller'

async function main() {
  const { DATABASE_URL, NPS_API_KEY } = process.env
  if (!DATABASE_URL || !NPS_API_KEY) throw new Error('DATABASE_URL and NPS_API_KEY are required')
  const pool = new Pool({ connectionString: DATABASE_URL, max: 1 })
  try {
    const result = await runPoll(
      pgPollStore(pool),
      () => fetchAllNpsAlerts(NPS_API_KEY),
      (code) => ({
        park_code: code,
        name: (names as Record<string, string>)[code] || code,
        designation: (designations as Record<string, string>)[code] || null,
      }),
      'github_actions'
    )
    console.log(JSON.stringify(result))
    if (result.status === 'failed') process.exitCode = 1
  } finally {
    await pool.end()
  }
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err)
  process.exitCode = 1
})
