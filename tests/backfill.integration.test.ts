// Runs the era 1 backfill against a disposable Postgres with synthetic legacy rows.
import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, writeFileSync, mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import pg from 'pg'
import { backfill } from '../scripts/backfill-era1'
import { runPoll } from '../lib/poller'
import { pgPollStore } from '../lib/poll-store-pg'
import type { NPSAlert } from '../lib/nps'

const url = process.env.TEST_DATABASE_URL
const skip = !url && 'TEST_DATABASE_URL not set'
let pool: pg.Pool
const q = async (sql: string, p: unknown[] = []) => (await pool.query(sql, p)).rows

const legacy = [
  // Alert 1: live before collection (censored), re-indexed, edited, then reverted.
  ['a1', 'Road closed', '2025-12-20', '2026-01-03 15:00:05', false],
  ['a1', 'Road closed', '2026-01-05', '2026-01-05 15:00:04', false],
  ['a1', 'Road open', '2026-03-10', '2026-03-10 12:00:05', false],
  ['a1', 'Road closed', '2026-04-01', '2026-04-01 18:00:04', true],
  // Alert 2: appeared in era 1, gone by cutover.
  ['a2', 'Fire', '2026-06-01', '2026-06-01 09:00:06', false],
  // Alert 3: appeared after GitHub history begins, still live.
  ['a3', 'Bears', '2026-11-30', '2026-11-30 18:00:03', true],
] as const

const feedAtCutover: NPSAlert[] = [
  { id: 'a1', parkCode: 'yose', title: 'Road closed', description: 'd', category: 'Caution', url: '', lastIndexedDate: '2026-04-01' },
  { id: 'a3', parkCode: 'yose', title: 'Bears', description: 'd', category: 'Caution', url: '', lastIndexedDate: '2026-11-30' },
]

let runsCsv = ''

before(async () => {
  if (skip) return
  pool = new pg.Pool({ connectionString: url })
  await pool.query('drop schema public cascade; create schema public;')
  await pool.query(readFileSync('tests/sql/legacy-schema.sql', 'utf8'))
  const { rows: [park] } = await pool.query(`insert into parks (park_code, name) values ('yose', 'Yosemite') returning id`)
  for (const [id, title, nps, fetched, active] of legacy) {
    await pool.query(
      `insert into alerts (park_id, nps_alert_id, title, description, category, url, last_updated_by_nps, is_active, fetched_at)
       values ($1, $2, $3, 'd', 'Caution', '', $4, $5, $6)`,
      [park.id, id, title, nps, active, fetched]
    )
  }
  await pool.query(readFileSync('supabase/migrations/20261214000000_era2_schema.sql', 'utf8'))

  // GitHub history starts Mar 5; polls every 6 hours until Dec 13, one failure.
  const lines = ['run_id,run_number,event,status,conclusion,created_at,run_started_at,updated_at,run_attempt']
  let n = 1
  for (let ts = Date.parse('2026-03-05T00:00:00Z'); ts <= Date.parse('2026-12-13T00:00:00Z'); ts += 6 * 3600e3, n++) {
    const iso = new Date(ts).toISOString()
    const concl = n === 10 ? 'failure' : 'success'
    lines.push(`${n},${n},"schedule","completed","${concl}","${iso}","${iso}","${iso}",1`)
  }
  const dir = mkdtempSync(join(tmpdir(), 'runs-'))
  runsCsv = join(dir, 'runs.csv')
  writeFileSync(runsCsv, lines.join('\n') + '\n')
})
after(async () => { if (pool) await pool.end() })

test('backfill converts legacy rows and passes its checks', { skip }, async () => {
  const client = await pool.connect()
  try {
    await client.query('begin')
    const r = await backfill(client, feedAtCutover, runsCsv, false)
    await client.query('commit')
    assert.equal(r.counts.alerts, 3)
    assert.equal(r.collapsed, 1) // the re-index of alert 1
    assert.equal(r.counts.versions, 5)
  } finally {
    client.release()
  }

  const a1 = await q(`select v.seq, v.title, v.nps_last_indexed_date::text as nps from alert_versions v
                      join alerts a on a.id = v.alert_id where a.nps_alert_id = 'a1' order by seq`)
  assert.deepEqual(a1, [
    { seq: 1, title: 'Road closed', nps: '2026-01-05' },
    { seq: 2, title: 'Road open', nps: '2026-03-10' },
    { seq: 3, title: 'Road closed', nps: '2026-04-01' },
  ])

  const alerts = await q(`select nps_alert_id, is_current, first_seen_censored, removed_at is not null as removed
                          from alerts order by nps_alert_id`)
  assert.deepEqual(alerts, [
    { nps_alert_id: 'a1', is_current: true, first_seen_censored: true, removed: false },
    { nps_alert_id: 'a2', is_current: false, first_seen_censored: false, removed: true },
    { nps_alert_id: 'a3', is_current: true, first_seen_censored: false, removed: false },
  ])

  // a3 was seen at 18:00:03 by the 18:00 run; the window opens at the 12:00 run.
  const [ev] = await q(`select e.not_before, e.occurred_at from alert_events e join alerts a on a.id = e.alert_id
                        where a.nps_alert_id = 'a3' and e.type = 'appeared'`)
  assert.equal(ev.not_before.toISOString(), '2026-11-30T12:00:00.000Z')
  assert.equal(ev.occurred_at.toISOString(), '2026-11-30T18:00:03.000Z')

  // a2's removal window runs from its last sighting to the last legacy poll.
  const [rm] = await q(`select e.not_before, e.occurred_at from alert_events e join alerts a on a.id = e.alert_id
                        where a.nps_alert_id = 'a2' and e.type = 'removed'`)
  assert.equal(rm.not_before.toISOString(), '2026-06-01T09:00:06.000Z')
  assert.equal(rm.occurred_at.toISOString(), '2026-12-13T00:00:00.000Z')

  // Legacy table untouched.
  const [{ n }] = await q(`select count(*)::int n from alerts_legacy`)
  assert.equal(n, legacy.length)
})

test('first era 2 poll after the backfill sees, edits and adds correctly', { skip }, async () => {
  const feed: NPSAlert[] = [
    feedAtCutover[0],
    { ...feedAtCutover[1], title: 'Bears active' },
    { id: 'a4', parkCode: 'yose', title: 'New', description: 'd', category: 'Caution', url: '', lastIndexedDate: '2026-12-14' },
  ]
  const r = await runPoll(pgPollStore(pool), async () => ({ alerts: feed, total: feed.length }),
    c => ({ park_code: c, name: c, designation: null }), 'test')
  assert.equal(r.status, 'ok')
  if (r.status === 'ok') {
    assert.deepEqual(
      { seen: r.counts.seen, edited: r.counts.edited, appeared: r.counts.appeared, reappeared: r.counts.reappeared },
      { seen: 1, edited: 1, appeared: 1, reappeared: 0 }
    )
  }
})

test('backfill refuses to run twice without reset, and reset is refused after era 2 polls', { skip }, async () => {
  const client = await pool.connect()
  try {
    await client.query('begin')
    await assert.rejects(backfill(client, feedAtCutover, runsCsv, false), /already has/)
    await client.query('rollback')
    await client.query('begin')
    await assert.rejects(backfill(client, feedAtCutover, runsCsv, true), /era 2 polls exist/)
    await client.query('rollback')
  } finally {
    client.release()
  }
})
