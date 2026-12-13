import { test } from 'node:test'
import assert from 'node:assert/strict'
import { hazardCalendar } from '../lib/hazards'
import type { AlertRecord } from '../lib/alert-history'

const rec = (text: string, seen: string, nps: string | null): AlertRecord => ({
  npsAlertId: text, parkId: 'p', isActive: true, removedAt: null, firstSeenAt: seen,
  current: { id: text, title: 't', description: text, category: null, url: null, npsDate: nps, seenAt: seen },
  versions: [{ id: text, title: 't', description: text, category: null, url: null, npsDate: nps, seenAt: seen }],
})

test('hazardCalendar counts by posted month and skips pre-record alerts', () => {
  const h = hazardCalendar(
    [rec('Heavy snow closed the road', '2026-02-10T12:00:00Z', '2026-02-09'), rec('Snow chains required', '2026-01-09T12:00:00Z', '2025-12-01'), rec('Rockfall on trail', '2026-02-11T12:00:00Z', null)],
    ['2026-01', '2026-02']
  )
  const row = (label: string) => h.rows.find((r) => r.label === label)!.counts
  assert.deepEqual(row('Snow'), [0, 1])
  assert.deepEqual(row('Rockfall, landslide'), [0, 1])
  assert.deepEqual(h.totals, [0, 2])
})
