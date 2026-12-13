import { test } from 'node:test'
import assert from 'node:assert/strict'
import { groupByRun } from '../lib/runs'

test('groupByRun splits on gaps', () => {
  const at = ['2026-01-01T12:02:00Z', '2026-01-01T12:01:00Z', '2026-01-01T11:00:00Z']
  assert.deepEqual(groupByRun(at, (x) => x).map((g) => g.items.length), [2, 1])
})
