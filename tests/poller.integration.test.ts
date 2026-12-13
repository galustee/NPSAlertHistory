// Runs the real migration and apply_poll() against a disposable Postgres.
// Skipped unless TEST_DATABASE_URL is set (CI starts a postgres service).
import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { Pool } from 'pg'
import { runPoll } from '../lib/poller'
import { pgPollStore } from '../lib/poll-store-pg'
import type { NPSAlert } from '../lib/nps'

const url = process.env.TEST_DATABASE_URL
const skip = !url && 'TEST_DATABASE_URL not set'
let pool: Pool

const alert = (id: string, title = `title ${id}`, park = 'yose'): NPSAlert => ({
  id, parkCode: park, title, description: 'd', category: 'Caution', url: '', lastIndexedDate: '2026-12-13 00:00:00.0',
})
const park = (code: string) => ({ park_code: code, name: `Park ${code}`, designation: 'National Park' })

// Filler alerts keep single removals above the 80% short-feed guard.
const filler = Array.from({ length: 20 }, (_, i) => alert(`f${i}`))

async function poll(feed: NPSAlert[], withFiller = true) {
  const all = withFiller ? [...filler, ...feed] : feed
  const r = await runPoll(pgPollStore(pool), async () => ({ alerts: all, total: all.length }), park, 'test')
  if (r.status !== 'ok') assert.fail(`poll ${r.status}: ${'error' in r ? r.error : r.reason}`)
  return r
}
const q = async (sql: string, params: unknown[] = []) => (await pool.query(sql, params)).rows

before(async () => {
  if (skip) return
  pool = new Pool({ connectionString: url })
  await pool.query('drop schema public cascade; create schema public;')
  await pool.query(readFileSync('tests/sql/legacy-schema.sql', 'utf8'))
  await pool.query(readFileSync('supabase/migrations/20261214000000_era2_schema.sql', 'utf8'))
})
after(async () => { if (pool) await pool.end() })

test('full lifecycle: appear, see, edit, miss, remove, reappear', { skip }, async () => {
  let r = await poll([alert('1'), alert('2'), alert('3')])
  assert.equal(r.counts.appeared, 23)

  r = await poll([alert('1'), alert('2', 'edited'), alert('3')])
  assert.equal(r.counts.edited, 1)
  assert.equal(r.counts.seen, 22)

  // 3 goes missing once: pending only.
  r = await poll([alert('1'), alert('2', 'edited')])
  assert.equal(r.counts.missed, 1)
  let [a3] = await q(`select a.* from alerts a where nps_alert_id = '3'`)
  assert.equal(a3.is_current, true)
  assert.ok(a3.missed_at)
  const firstMiss = a3.missed_at as Date
  const lastSeen = a3.last_seen_at as Date

  // Second miss removes it, dated to the first miss, window from last sighting.
  r = await poll([alert('1'), alert('2', 'edited')])
  assert.equal(r.counts.removed, 1)
  ;[a3] = await q(`select * from alerts where nps_alert_id = '3'`)
  assert.equal(a3.is_current, false)
  assert.equal(a3.removed_at.getTime(), firstMiss.getTime())
  const [ev] = await q(`select e.* from alert_events e join alerts a on a.id = e.alert_id
                        where a.nps_alert_id = '3' and e.type = 'removed'`)
  assert.equal(ev.not_before.getTime(), lastSeen.getTime())

  // Comes back with new wording.
  r = await poll([alert('1'), alert('2', 'edited'), alert('3', 'back')])
  assert.equal(r.counts.reappeared, 1)
  ;[a3] = await q(`select * from alerts where nps_alert_id = '3'`)
  assert.equal(a3.is_current, true)
  assert.equal(a3.removed_at, null)
  assert.equal(a3.version_count, 2)

  const events = await q(`select type, count(*)::int n from alert_events group by type order by type`)
  assert.deepEqual(events, [
    { type: 'appeared', n: 23 }, { type: 'edited', n: 1 }, { type: 'reappeared', n: 1 }, { type: 'removed', n: 1 },
  ])
})

test('a single miss followed by a sighting does not remove', { skip }, async () => {
  await poll([alert('1'), alert('2', 'edited'), alert('3', 'back'), alert('4')])
  await poll([alert('1'), alert('2', 'edited'), alert('3', 'back')])
  await poll([alert('1'), alert('2', 'edited'), alert('3', 'back'), alert('4')])
  const [a4] = await q(`select * from alerts where nps_alert_id = '4'`)
  assert.equal(a4.is_current, true)
  assert.equal(a4.missed_at, null)
})

test('short feed skips removals', { skip }, async () => {
  const r = await poll([alert('1')], false)
  assert.equal(r.removalsSkipped, true)
  assert.equal(r.counts.missed, 0)
  const [{ n }] = await q(`select count(*)::int n from alerts where missed_at is not null`)
  assert.equal(n, 0)
})

test('failed fetch marks the run failed and changes nothing', { skip }, async () => {
  const before = await q(`select count(*)::int n from alert_events`)
  const r = await runPoll(pgPollStore(pool), async () => { throw new Error('NPS down') }, park, 'test')
  assert.equal(r.status, 'failed')
  const [run] = await q(`select status, error from poll_runs where id = $1`, [r.runId])
  assert.deepEqual(run, { status: 'failed', error: 'NPS down' })
  assert.deepEqual(await q(`select count(*)::int n from alert_events`), before)
})

test('stale diff is rejected', { skip }, async () => {
  const store = pgPollStore(pool)
  const run = await store.startRun('test')
  await assert.rejects(
    store.applyPoll({ runId: run.id, baseRunId: 1, npsTotal: 0, parks: [],
      diff: { appeared: [], edited: [], reappeared: [], seen: [], missed: [], removed: [], removals_skipped: false, duplicates: 0 } }),
    /stale diff/
  )
  await store.finishRun(run.id, 'failed', 'test')
})

test('new park codes are added; alerts_compat has legacy shape', { skip }, async () => {
  await poll([alert('1'), alert('2', 'edited'), alert('3', 'back'), alert('4'), alert('9', 'grand', 'grca')])
  const [p] = await q(`select * from parks where park_code = 'grca'`)
  assert.equal(p.name, 'Park grca')
  const rows = await q(`select nps_alert_id, title, is_active from alerts_compat where nps_alert_id = '2' order by fetched_at`)
  assert.deepEqual(rows, [
    { nps_alert_id: '2', title: 'title 2', is_active: false },
    { nps_alert_id: '2', title: 'edited', is_active: true },
  ])
})

test('nightly invariant checks return no rows', { skip }, async () => {
  const sql = readFileSync('supabase/checks.sql', 'utf8')
  for (const check of sql.split(/;\s*\n/).map(s => s.trim()).filter(s => /\bselect\b/i.test(s))) {
    const rows = await q(check)
    assert.deepEqual(rows, [], check)
  }
})
