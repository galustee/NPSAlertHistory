import { test } from 'node:test'
import assert from 'node:assert/strict'
import { busiestParks, mostEdited, toCsv, weeklyNew } from '../lib/insights'
import type { AlertSummary } from '../lib/queries'

function a(id: string, park: string, first: string, category: string, versions: number, active = true): AlertSummary {
  return { parkCode: park, parkName: park.toUpperCase(), npsAlertId: id, title: id, category, isActive: active, firstSeenAt: first, latestSeenAt: first, versionCount: versions }
}

const alerts = [
  a('x', 'mora', '2026-01-03T12:00:00Z', 'Park Closure', 5),
  a('y', 'mora', '2026-01-14T12:00:00Z', 'Park Closure', 1),
  a('z', 'yose', '2026-01-15T12:00:00Z', 'Danger', 9, false),
]

test('weeklyNew skips the censored first week', () => {
  const w = weeklyNew(alerts, '2026-01-20T00:00:00Z')
  assert.deepEqual(w.weeks, ['2026-01-05', '2026-01-12', '2026-01-19'])
  assert.deepEqual(w.counts.closure, [0, 1, 0])
  assert.deepEqual(w.counts.danger, [0, 1, 0])
})

test('rankings', () => {
  assert.equal(mostEdited(alerts, 1)[0].npsAlertId, 'z')
  const parks = busiestParks(alerts, [])
  assert.deepEqual(parks.map((p) => [p.code, p.wordings, p.current]), [['yose', 9, 0], ['mora', 6, 2]])
})

test('csv quoting', () => {
  assert.equal(toCsv(['a', 'b'], [['x, y', 'say "hi"']]), 'a,b\n"x, y","say ""hi"""\n')
})
