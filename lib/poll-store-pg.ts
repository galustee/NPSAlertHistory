import type { Pool } from 'pg'
import type { KnownAlert } from './diff-snapshot'
import type { PollStore } from './poller'

const POLL_STATE =
  'select alert_id, park_code, nps_alert_id, is_current, missed_at, content_hash from alert_poll_state'

const toKnown = (r: Omit<KnownAlert, 'missed_at'> & { missed_at: Date | null }): KnownAlert => ({
  ...r,
  missed_at: r.missed_at ? r.missed_at.toISOString() : null,
})

/** PollStore over a direct Postgres connection (tests and scripts). */
export function pgPollStore(pool: Pool): PollStore {
  return {
    async startRun(trigger) {
      const { rows } = await pool.query(
        `insert into poll_runs (trigger, status) values ($1, 'running') returning id, started_at`,
        [trigger]
      )
      return { id: Number(rows[0].id), started_at: rows[0].started_at.toISOString() }
    },
    async otherRunInProgress(runId) {
      const { rows } = await pool.query(
        `select 1 from poll_runs where status = 'running' and id < $1
           and started_at >= now() - interval '5 minutes' limit 1`,
        [runId]
      )
      return rows.length > 0
    },
    async latestOkRun() {
      const { rows } = await pool.query(
        `select id, fetched from poll_runs where status = 'ok' order by started_at desc, id desc limit 1`
      )
      return rows[0] ? { id: Number(rows[0].id), fetched: rows[0].fetched } : null
    },
    async loadCurrent() {
      const { rows } = await pool.query(`${POLL_STATE} where is_current`)
      return rows.map(toKnown)
    },
    async loadByNpsId(npsAlertIds) {
      const { rows } = await pool.query(`${POLL_STATE} where nps_alert_id = any($1)`, [npsAlertIds])
      return rows.map(toKnown)
    },
    async applyPoll({ runId, baseRunId, diff, parks, npsTotal }) {
      const { rows } = await pool.query(`select apply_poll($1, $2, $3, $4, $5) as r`, [
        runId, baseRunId, JSON.stringify(diff), JSON.stringify(parks), npsTotal,
      ])
      return rows[0].r
    },
    async finishRun(runId, status, message) {
      await pool.query(
        `update poll_runs set status = $2, error = $3, finished_at = now() where id = $1`,
        [runId, status, message]
      )
    },
  }
}
