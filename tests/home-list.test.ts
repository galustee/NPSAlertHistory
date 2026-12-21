import { test } from 'node:test'
import assert from 'node:assert/strict'
import { currentSevereAlerts, isHolidayTitle } from '../lib/home-list'
import type { AlertSummary } from '../lib/queries'

function a(id: string, park: string, day: string, title: string, opts: { category?: string; active?: boolean; changed?: string } = {}): AlertSummary {
  return {
    parkCode: park,
    parkName: park.toUpperCase(),
    npsAlertId: id,
    title,
    category: opts.category ?? 'Park Closure',
    isActive: opts.active ?? true,
    firstSeenAt: `${day}T15:00:00Z`,
    latestSeenAt: `${opts.changed ?? day}T15:00:00Z`,
    versionCount: opts.changed ? 2 : 1,
    firstNpsDate: day,
    editSeenAt: [],
  }
}

test('lists only closures and danger alerts that are still posted, newest first', () => {
  const list = currentSevereAlerts(
    [
      a('1', 'yose', '2026-11-14', 'Tioga Road closed'),
      a('2', 'yose', '2026-12-09', 'Rockfall', { category: 'Danger' }),
      a('3', 'yose', '2026-12-10', 'Chains required', { category: 'Caution' }),
      a('4', 'yose', '2026-12-11', 'Trail closed', { active: false }),
    ],
    new Set(['yose'])
  )
  assert.deepEqual(list.map((x) => x.title), ['Rockfall', 'Tioga Road closed'])
})

test('an alert reworded for a new closure moves up and is marked as updated', () => {
  const list = currentSevereAlerts(
    [a('1', 'sagu', '2026-12-17', 'Loop drive'), a('2', 'olym', '2026-12-06', 'Ridge road', { changed: '2026-12-20' })],
    new Set()
  )
  assert.deepEqual(list.map((x) => [x.title, x.day, x.updated]), [
    ['Ridge road', '2026-12-20', true],
    ['Loop drive', '2026-12-17', false],
  ])
})

test('merges the same wording posted by several parks on one day, but not across the national park line', () => {
  const list = currentSevereAlerts(
    [
      a('1', 'goga', '2026-12-10', 'Bridge closed'),
      a('2', 'fopo', '2026-12-10', 'Bridge closed'),
      a('3', 'yose', '2026-12-10', 'Bridge closed'),
    ],
    new Set(['yose'])
  )
  assert.equal(list.length, 2)
  assert.deepEqual(list.find((x) => !x.isNationalPark)?.parks.map((p) => p.code), ['goga', 'fopo'])
})

test('isHolidayTitle matches holiday closures and nothing longer', () => {
  for (const t of ['Park closed for Christmas Day Holiday', 'Closed New Year’s Day', 'Thanksgiving hours', 'Holiday Closure']) {
    assert.equal(isHolidayTitle(t), true, t)
  }
  assert.equal(isHolidayTitle('New yearling elk on Holidayville Road'), false)
})
