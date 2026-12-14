import { test } from 'node:test'
import assert from 'node:assert/strict'
import { alertAgeDistribution, busiestParks, mostEditedGroups, staleness, titleStem, toCsv, versionHistogram, weeklyActivity } from '../lib/insights'
import type { AlertSummary } from '../lib/queries'

function a(
  id: string,
  park: string,
  first: string,
  category: string,
  versions: number,
  opts: { active?: boolean; nps?: string | null; title?: string; edits?: string[] } = {}
): AlertSummary {
  return {
    parkCode: park,
    parkName: park.toUpperCase(),
    npsAlertId: id,
    title: opts.title ?? id,
    category,
    isActive: opts.active ?? true,
    firstSeenAt: first,
    latestSeenAt: first,
    versionCount: versions,
    firstNpsDate: opts.nps ?? null,
    editSeenAt: opts.edits ?? [],
  }
}

test('weeklyActivity dates new alerts by NPS date and leaves out pre-record alerts', () => {
  const alerts = [
    // Already up long before the record, first captured on Jan 9: not new.
    a('old', 'mora', '2026-01-09T12:00:00Z', 'Park Closure', 1, { nps: '2025-11-01' }),
    // Posted Jan 7, captured late on Jan 14: counts in the week of Jan 5.
    a('late', 'mora', '2026-01-14T12:00:00Z', 'Danger', 2, { nps: '2026-01-07', edits: ['2026-01-20T15:00:00Z'] }),
    a('new', 'yose', '2026-01-15T12:00:00Z', 'Caution', 1),
  ]
  const w = weeklyActivity(alerts, '2026-01-21T00:00:00Z')
  assert.deepEqual(w.weeks, ['2026-01-05', '2026-01-12', '2026-01-19'])
  assert.deepEqual(w.posted, [1, 1, 0])
  assert.deepEqual(w.edits, [0, 0, 1])
  assert.deepEqual(w.byCategory.danger, [1, 0, 0])
})

test('titleStem keeps the recurring part of a status title', () => {
  assert.equal(titleStem('Paradise Road Status: Gate at Longmire CLOSED today'), 'Paradise Road Status')
  assert.equal(titleStem('Tioga Road - Closed for the season'), 'Tioga Road')
  assert.equal(titleStem('Bear activity near campground'), 'Bear activity near campground')
  assert.equal(titleStem('Hurricane Ridge Road Status 4/21/26 8:00 AM'), 'Hurricane Ridge Road Status')
  assert.equal(titleStem('Hurricane Ridge Road CLOSED 5/16/26 7:30 AM'), 'Hurricane Ridge Road CLOSED')
  assert.equal(titleStem('Sept 1: Hoh Rain Forest Road Closed'), 'Hoh Rain Forest Road Closed')
  assert.equal(titleStem('Update: Skyline Drive Closed'), 'Skyline Drive Closed')
})

test('mostEditedGroups merges re-posted status boards', () => {
  const alerts = [
    a('p1', 'mora', '2026-01-03T00:00:00Z', 'Park Closure', 40, { title: 'Paradise Road Status: CLOSED' }),
    a('p2', 'mora', '2026-02-03T00:00:00Z', 'Park Closure', 30, { title: 'Paradise Road Status: Open' }),
    a('z', 'yose', '2026-01-15T12:00:00Z', 'Danger', 9),
    a('once', 'yose', '2026-01-15T12:00:00Z', 'Danger', 1),
  ]
  const g = mostEditedGroups(alerts)
  assert.deepEqual(g.map((x) => [x.stem, x.alerts, x.versions, x.top.npsAlertId]), [
    ['Paradise Road Status', 2, 70, 'p1'],
    ['z', 1, 9, 'z'],
  ])
})

test('versionHistogram and busiestParks', () => {
  const alerts = [a('x', 'mora', '2026-01-03T00:00:00Z', 'Park Closure', 5), a('y', 'mora', '2026-01-14T00:00:00Z', 'Park Closure', 1), a('z', 'yose', '2026-01-15T00:00:00Z', 'Danger', 60, { active: false })]
  assert.deepEqual(versionHistogram(alerts).map((b) => b.alerts), [1, 0, 1, 0, 0, 0, 1])
  assert.deepEqual(busiestParks(alerts, []).map((p) => [p.code, p.alerts, p.versions, p.current]), [['mora', 2, 6, 2], ['yose', 1, 60, 0]])
})

test('staleness counts pre-record and unchanged alerts posted now', () => {
  const alerts = [a('x', 'mora', '2026-01-03T00:00:00Z', 'Park Closure', 1, { nps: '2025-12-01' }), a('y', 'mora', '2026-11-01T00:00:00Z', 'Caution', 1)]
  assert.deepEqual(staleness(alerts, '2026-12-13T00:00:00Z'), { postedNow: 2, beforeRecord: 1, unchanged180: 1 })
})

test('alertAgeDistribution buckets active alerts by days unchanged and ignores inactive alerts', () => {
  const alerts = [
    a('fresh', 'mora', '2026-12-10T00:00:00Z', 'Caution', 1),
    a('month', 'yose', '2026-11-20T00:00:00Z', 'Information', 1),
    a('stale', 'acad', '2026-02-01T00:00:00Z', 'Park Closure', 1),
    a('past', 'gett', '2026-01-10T00:00:00Z', 'Information', 1, { active: false }),
  ]
  const buckets = alertAgeDistribution(alerts, '2026-12-13T00:00:00Z')
  assert.deepEqual(
    buckets.map((b) => [b.key, b.count]),
    [
      ['lt7', 1],
      ['d7_30', 1],
      ['d30_90', 0],
      ['d90_180', 0],
      ['gte180', 1],
    ]
  )
  assert.equal(buckets[4].samples[0].npsAlertId, 'stale')
  assert.ok(buckets[4].samples[0].daysUnchanged >= 300)
})

test('csv quoting', () => {
  assert.equal(toCsv(['a', 'b'], [['x, y', 'say "hi"']]), 'a,b\n"x, y","say ""hi"""\n')
})
