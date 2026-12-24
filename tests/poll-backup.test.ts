import { test } from 'node:test'
import assert from 'node:assert/strict'
import { execSync } from 'node:child_process'
import { mkdtempSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { backupPoll } from '../lib/poll-backup'
import type { PollStore } from '../lib/poller'

const now = Date.parse('2026-12-24T04:00:00Z')
const ago = (min: number) => new Date(now - min * 60_000).toISOString()

function setup() {
  const calls: string[] = []
  const store: PollStore = {
    async startRun(trigger) { calls.push(trigger); return { id: 1, started_at: ago(0) } },
    async otherRunInProgress() { return false },
    async latestOkRun() { return null },
    async loadCurrent() { return [] },
    async loadByNpsId() { return [] },
    async applyPoll({ parks }) { calls.push(`applied ${parks.map((p) => p.name)}`); return { appeared: 1 } },
    async finishRun() {},
  }
  const alert = { id: 'a', parkCode: 'yose', title: 't', description: 'd', category: 'Caution', url: '', lastIndexedDate: '' }
  const run = (lastOkAt: string | null, force = false) =>
    backupPoll({ store, lastOkAt, force, now, trigger: 'backup', fetchFeed: async () => ({ alerts: [alert], total: 1 }) })
  return { calls, run }
}

test('stays out of the way while the regular poll is succeeding', async () => {
  const { calls, run } = setup()
  assert.deepEqual(await run(ago(8)), { status: 'not_needed', ageMinutes: 8 })
  assert.deepEqual(calls, [])
})

test('takes over once a regular poll has been missed, or if none ever succeeded', async () => {
  for (const last of [ago(22), null]) {
    const { calls, run } = setup()
    assert.equal((await run(last)).status, 'ok')
    assert.deepEqual(calls, ['backup', 'applied yose'])
  }
})

test('can be forced for a test', async () => {
  const { run } = setup()
  assert.equal((await run(ago(1), true)).status, 'ok')
})

test('the committed Edge Function bundle is up to date', () => {
  const out = join(mkdtempSync(join(tmpdir(), 'edge-')), 'bundle.js')
  const build = JSON.parse(readFileSync('package.json', 'utf8')).scripts['build:edge'] as string
  execSync(`npx ${build.replace(/--outfile=\S+/, `--outfile=${out}`)}`, { stdio: 'pipe' })
  assert.equal(readFileSync(out, 'utf8'), readFileSync('supabase/functions/poll-backup/bundle.js', 'utf8'), 'run npm run build:edge')
})
