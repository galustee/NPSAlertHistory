import { test } from 'node:test'
import assert from 'node:assert/strict'
import { hazardCalendar, HAZARDS } from '../lib/hazards'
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

test('hazardCalendar ignores place-name false positives like Hurricane Ridge, Bear Lake, and Fire Island', () => {
  const h = hazardCalendar(
    [
      rec('Hurricane Ridge Road Closed 12/14 - 12/17 for winter operations', '2026-01-14T12:00:00Z', '2026-01-14'),
      rec('Bear Lake Road parking lot is full today', '2026-07-10T12:00:00Z', '2026-07-10'),
      rec('Fire Island National Seashore ferry schedule', '2026-06-15T12:00:00Z', '2026-06-15'),
      rec('Hurricane Helene storm damage closed Blue Ridge Parkway', '2026-09-28T12:00:00Z', '2026-09-28'),
      rec('Active black bear spotted near campground; store food properly', '2026-07-12T12:00:00Z', '2026-07-12'),
    ],
    ['2026-01', '2026-06', '2026-07', '2026-09']
  )
  const row = (label: string) => h.rows.find((r) => r.label === label)!.counts
  assert.deepEqual(row('Storm, hurricane'), [0, 0, 0, 1])
  assert.deepEqual(row('Bears'), [0, 0, 1, 0])
  assert.deepEqual(row('Fire'), [0, 0, 0, 0])
})

test('the Ice Age Trail is not an ice alert', () => {
  const ice = HAZARDS.find((h) => h.label === 'Ice')!.pattern
  assert.ok(ice.test('Expect ice on the road'))
  assert.ok(!ice.test('Reroute on the Ice Age National Scenic Trail'))
})
