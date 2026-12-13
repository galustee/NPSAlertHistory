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
