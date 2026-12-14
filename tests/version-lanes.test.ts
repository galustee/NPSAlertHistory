import { test } from 'node:test'
import assert from 'node:assert/strict'
import { versionLanes } from '../lib/version-lanes'
import type { AlertVersion } from '../lib/alert-history'

const v = (title: string, at: string): AlertVersion => ({ id: at, title, description: '', category: null, url: null, npsDate: null, seenAt: at })

test('versionLanes groups by title and trims the shared prefix', () => {
  const lanes = versionLanes([
    v('Road Status: Closed', '2026-03-03T00:00:00Z'),
    v('Road Status: Open', '2026-03-02T00:00:00Z'),
    v('Road Status: Closed', '2026-03-01T00:00:00Z'),
  ])
  assert.deepEqual(lanes.map((l) => [l.label, l.ticks.map((t) => t.n)]), [
    ['Closed', [3, 1]],
    ['Open', [2]],
  ])
})
test('versionLanes records edit magnitude and category changes per tick', () => {
  const lanes = versionLanes([
    { id: '3', title: 'Road Closed', description: 'Road closed due to heavy snow.', category: 'Park Closure', url: null, npsDate: null, seenAt: '2026-03-03T00:00:00Z' },
    { id: '2', title: 'Road Open', description: 'Road open with chains required.', category: 'Caution', url: null, npsDate: null, seenAt: '2026-03-02T00:00:00Z' },
    { id: '1', title: 'Road Open', description: 'Road open.', category: 'Caution', url: null, npsDate: null, seenAt: '2026-03-01T00:00:00Z' },
  ])
  const allTicks = lanes.flatMap((l) => l.ticks)
  const t1 = allTicks.find((t) => t.n === 1)!
  const t2 = allTicks.find((t) => t.n === 2)!
  const t3 = allTicks.find((t) => t.n === 3)!
  assert.equal(t1.added, 0)
  assert.equal(t1.catChanged, false)
  assert.ok(t2.added > 0 && t2.catChanged === false)
  assert.ok(t3.added > 0 && t3.removed > 0 && t3.catChanged === true)
})
