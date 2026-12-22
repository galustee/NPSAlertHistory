import { test } from 'node:test'
import assert from 'node:assert/strict'
import type { CauseKey } from '../lib/causes'
import type { AlertSummary } from '../lib/queries'
import { headlines, oldestPosted, seasonMaps } from '../lib/trends'
import { postedByDay, STACK, yearData } from '../lib/year'

let n = 0
function alert(postedDay: string, cause: CauseKey, extra: Partial<AlertSummary> = {}): AlertSummary {
  n++
  return {
    parkCode: 'yose',
    parkName: 'Yosemite National Park',
    npsAlertId: `a${n}`,
    title: `Alert ${n}`,
    category: 'Information',
    isActive: false,
    firstSeenAt: postedDay + 'T15:00:00Z',
    latestSeenAt: postedDay + 'T15:00:00Z',
    versionCount: 1,
    firstNpsDate: postedDay,
    editSeenAt: [],
    postedDay,
    cause,
    ...extra,
  }
}
const many = (count: number, day: string, cause: CauseKey) => Array.from({ length: count }, () => alert(day, cause))

test('counts each alert once, on the day it was posted', () => {
  const alerts = [alert('2025-06-01', 'fire'), alert('2026-01-05', 'snow'), alert('2026-01-05', 'other'), alert('2026-01-07', 'storm')]
  const y = yearData(alerts, '2026-01-08')
  assert.equal(y.days[0], '2026-01-02')
  assert.equal(y.days.length, 7)
  assert.equal(y.total, 3) // the 2025 alert was already up when the record began
  assert.deepEqual(y.counts[3], STACK.map((c) => (c === 'snow' || c === 'other' ? 1 : 0)))
})

test('stacks causes in a fixed order with grey on top', () => {
  const day = postedByDay([alert('2026-02-01', 'other'), alert('2026-02-01', 'snow'), alert('2026-02-01', 'fire')]).get('2026-02-01')!
  assert.deepEqual(day.map((a) => a.cause), ['fire', 'snow', 'other'])
})

test('labels busy days with a clear reason, well apart, and not the first full copy', () => {
  const y = yearData(
    [
      ...many(50, '2026-01-09', 'snow'),
      ...many(60, '2026-01-24', 'snow'),
      ...many(40, '2026-01-26', 'snow'),
      ...many(20, '2026-03-16', 'other'),
      ...many(15, '2026-07-01', 'heat'),
      ...many(14, '2026-09-25', 'storm'),
    ],
    '2026-12-20'
  )
  assert.deepEqual(y.callouts.map((c) => [c.date, c.about]), [['Jan 24', 'snow and ice'], ['Jul 1', 'heat']])
  assert.deepEqual(y.firstCopy, { i: 7, total: 50, date: 'Jan 9' })
})

test('oldest alerts: only those still up, longest first', () => {
  const old = alert('2015-05-21', 'other', { isActive: true })
  const newer = alert('2017-03-08', 'other', { isActive: true })
  assert.deepEqual(oldestPosted([newer, alert('2014-01-01', 'other'), old]), [old, newer])
})

test('headlines drop repeats and the lead-in most of them share', () => {
  const at = (day: string, title: string) => ({ seenAt: day + 'T15:00:00Z', title })
  const h = headlines({
    parkCode: 'mora',
    parkName: 'Mount Rainier National Park',
    npsAlertId: 'x',
    title: 'Paradise Road Status: Open',
    wordings: [
      at('2026-01-05', 'Paradise Road Status: Gate closed'),
      at('2026-01-06', 'Paradise Road Status: Gate closed'),
      at('2026-01-07', 'Paradise Road Status: Open'),
      at('2026-01-08', 'Gate closed again'),
    ],
  })
  assert.equal(h.lead, 'Paradise Road Status')
  assert.deepEqual(h.changes, [{ day: '2026-01-05', title: 'Gate closed' }, { day: '2026-01-07', title: 'Open' }, { day: '2026-01-08', title: 'Gate closed again' }])
})

test('season maps count every alert and place the parks they can', () => {
  const geo = new Map([['yose', { lat: 37.85, lon: -119.56 }], ['sajh', { lat: 18.47, lon: -66.12 }]])
  const maps = seasonMaps([alert('2026-01-24', 'snow'), alert('2026-02-22', 'snow'), alert('2026-12-05', 'snow', { parkCode: 'sajh' })], geo)
  const winter = maps.find((m) => m.cause === 'snow')!.maps[0]
  assert.equal(winter.total, 3)
  assert.deepEqual(winter.dots.map((d) => d.n), [2])
})
