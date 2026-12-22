import { test } from 'node:test'
import assert from 'node:assert/strict'
import { activeAges, busiestDays, parkShares, peakMonth, postedWeeks } from '../lib/trends'
import type { AlertSummary, ParkSummary } from '../lib/queries'

function alert(id: string, park: string, day: string, over: Partial<AlertSummary> = {}): AlertSummary {
  return {
    parkCode: park,
    parkName: park.toUpperCase(),
    npsAlertId: id,
    title: id,
    category: 'Park Closure',
    isActive: true,
    firstSeenAt: day + 'T17:00:00Z',
    latestSeenAt: day + 'T17:00:00Z',
    versionCount: 1,
    firstNpsDate: day,
    editSeenAt: [],
    ...over,
  }
}

test('postedWeeks starts with the record, breaks on Mondays and drops older alerts', () => {
  const weeks = postedWeeks(
    [
      alert('before', 'yose', '2025-11-01'),
      alert('first', 'yose', '2026-01-04'),
      alert('second', 'yose', '2026-01-05', { category: 'Danger' }),
    ],
    '2026-01-13T17:00:00Z'
  )
  assert.deepEqual(weeks.map((w) => [w.from, w.to, w.total]), [
    ['2026-01-02', '2026-01-04', 1],
    ['2026-01-05', '2026-01-11', 1],
    ['2026-01-12', '2026-01-13', 0],
  ])
  assert.equal(weeks[1].counts.danger, 1)
})

test('busiestDays skips the partial first week and shows what the day was about', () => {
  const post = (title: string, park: string, day: string) => ({ day, parkCode: park, parkName: park, npsAlertId: title, title, category: null })
  const backlog = ['a', 'b', 'c', 'd', 'e'].map((p) => post('old ' + p, p, '2026-01-09'))
  const storm = ['a', 'b', 'c'].map((p) => post(`Winter storm at ${p}`, p, '2026-01-24'))
  const days = busiestDays([...backlog, ...storm, post('Elk rut', 'd', '2026-01-24'), post('next day', 'a', '2026-01-25')])
  assert.deepEqual(days.map((d) => [d.day, d.alerts, d.parks]), [['2026-01-24', 4, 4]])
  assert.deepEqual(days[0].examples.map((e) => e.title), ['Winter storm at a', 'Winter storm at b', 'Winter storm at c'])
})

test('activeAges counts only alerts posted now, oldest first', () => {
  const ages = activeAges(
    [
      alert('fresh', 'a', '2026-07-01'),
      alert('ancient', 'a', '2015-05-21', { category: 'Caution' }),
      alert('gone', 'a', '2026-01-10', { isActive: false }),
    ],
    '2026-07-03T17:00:00Z'
  )
  assert.equal(ages.total, 2)
  assert.deepEqual(ages.all, [1, 0, 0, 0, 1])
  assert.deepEqual(ages.byCategory.caution, [0, 0, 0, 0, 1])
  assert.deepEqual(ages.oldest.map((a) => a.title), ['ancient', 'fresh'])
})

test('parkShares flags only parks that chance does not explain', () => {
  const park = (code: string, recordedAlerts: number, severeAlerts: number) => ({ code, name: code, recordedAlerts, severeAlerts }) as ParkSummary
  const { average, parks } = parkShares([park('big', 100, 90), park('usual', 100, 48), park('small', 10, 6), park('tiny', 9, 9), park('low', 100, 20)])
  assert.ok(Math.abs(average - 164 / 310) < 1e-9)
  assert.deepEqual(Object.fromEntries(parks.map((p) => [p.code, p.side])), { big: 'above', usual: null, low: 'below', small: null })
})

test('peakMonth treats December and January as neighbours', () => {
  const winter = peakMonth([5, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 5])!
  assert.ok(Math.min(winter, 12 - winter) < 0.01)
  assert.equal(peakMonth(Array(12).fill(0)), null)
})
