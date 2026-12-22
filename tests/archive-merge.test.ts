import { test } from 'node:test'
import assert from 'node:assert/strict'
import { archiveCutoff, finishedRanges, mergeArchive, type StoredRow } from '../lib/archive-merge'

const row = (id: string, alertId: string, over: Partial<StoredRow> = {}): StoredRow => ({
  id, park_id: 'p1', nps_alert_id: alertId, title: id, description: null, category: null, url: null,
  last_updated_by_nps: null, fetched_at: '2026-03-01T00:00:00+00:00', removed_at: null, ...over,
})
const park = (id: string) => ({ id, park_code: id, name: id, designation: null })

test('a day counts as finished one hour after midnight UTC', () => {
  assert.equal(archiveCutoff(new Date('2026-12-22T00:59:59Z')), '2026-12-21T00:00:00Z')
  assert.equal(archiveCutoff(new Date('2026-12-22T01:00:00Z')), '2026-12-22T00:00:00Z')
})

test('finished ranges cover everything up to the cutoff without gaps', () => {
  const ranges = finishedRanges('2027-01-05T00:00:00Z')
  assert.equal(ranges.length, 13)
  assert.equal(ranges[0].from, null)
  for (let i = 1; i < ranges.length; i++) assert.equal(ranges[i].from, ranges[i - 1].to)
  assert.deepEqual(ranges[12], { from: '2027-01-01T00:00:00Z', to: '2027-01-05T00:00:00Z' })
  // On the first of a month the previous month is complete and no empty range is added.
  assert.equal(finishedRanges('2027-01-01T00:00:00Z').at(-1)?.to, '2027-01-01T00:00:00Z')
  assert.equal(finishedRanges('2027-01-01T00:00:00Z').length, 12)
})

test('live state overrides what the daily copy recorded', () => {
  const daily = [
    row('v1', 'edited'),
    row('v2', 'just-removed'),
    row('v3', 'long-gone', { removed_at: '2026-04-01T00:00:00+00:00' }),
    row('v4', 'came-back', { removed_at: '2026-04-01T00:00:00+00:00' }),
  ]
  const { rows } = mergeArchive([daily], [park('p1')], {
    rows: [row('v5', 'edited')],
    activeIds: ['v5', 'v4'],
    removed: [['v2', '2026-12-21T10:00:00+00:00']],
    parks: [],
  })
  const state = Object.fromEntries(rows.map((r) => [r.id, [r.is_active, r.removed_at]]))
  assert.deepEqual(state, {
    v1: [false, null],
    v2: [false, '2026-12-21T10:00:00+00:00'],
    v3: [false, '2026-04-01T00:00:00+00:00'],
    v4: [true, null],
    v5: [true, null],
  })
})

test('parks added since the daily copy are included once', () => {
  const { parks } = mergeArchive([], [park('p1')], { rows: [], activeIds: [], removed: [], parks: [park('p1'), park('p2')] })
  assert.deepEqual(parks.map((p) => p.id), ['p1', 'p2'])
})
