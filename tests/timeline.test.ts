import { test } from 'node:test'
import assert from 'node:assert/strict'
import { groupAlerts } from '../lib/alert-history'
import type { AlertRow } from '../lib/alert-rows'
import { alertSpan, durationLabel, inEffectDuring, isValidDay, shiftYears, weekOf, weeksBetween, wordingOn } from '../lib/timeline'

function row(id: string, alert: string, fetched: string, description: string, active: boolean): AlertRow {
  return { id, park_id: 'p', nps_alert_id: alert, title: 't', description, category: 'Caution', url: null, last_updated_by_nps: null, fetched_at: fetched, is_active: active }
}

const NOW = '2026-12-13T20:00:00Z'
const records = groupAlerts([
  row('1', 'live', '2026-03-01T15:00:00Z', 'v1', true),
  row('2', 'live', '2026-05-01T15:00:00Z', 'v2', true),
  row('3', 'gone', '2026-04-01T15:00:00Z', 'only', false),
])
const live = records.find((r) => r.npsAlertId === 'live')!
const gone = records.find((r) => r.npsAlertId === 'gone')!

test('spans: live alerts run to now, era 1 removals are open-ended', () => {
  assert.deepEqual(alertSpan(live, NOW), { start: '2026-03-01T15:00:00Z', end: NOW, ongoing: true, endKnown: true, startCensored: false })
  const s = alertSpan(gone, NOW)
  assert.equal(s.endKnown, false)
  assert.equal(s.end, '2026-04-01T15:00:00Z')
})

test('wording as of a day', () => {
  assert.equal(wordingOn(live, '2026-04-15')!.description, 'v1')
  assert.equal(wordingOn(live, '2026-05-01')!.description, 'v2')
  assert.equal(wordingOn(live, '2026-02-01'), null)
})

test('in effect: certain, possible and excluded', () => {
  const april = inEffectDuring(records, '2026-04-10', '2026-04-10', NOW)
  assert.deepEqual(april.map((x) => `${x.alert.npsAlertId}:${x.certain}:${x.wording.description}`).sort(), ['gone:false:only', 'live:true:v1'])
  const feb = inEffectDuring(records, '2026-02-01', '2026-02-02', NOW)
  assert.equal(feb.length, 0)
  const aprilFirst = inEffectDuring(records, '2026-04-01', '2026-04-01', NOW)
  assert.equal(aprilFirst.find((x) => x.alert.npsAlertId === 'gone')!.certain, true)
})

test('weeks and dates', () => {
  assert.equal(weekOf('2026-12-13'), '2026-12-07') // Sunday -> Monday before
  assert.equal(weekOf('2026-12-07'), '2026-12-07')
  assert.deepEqual(weeksBetween('2026-12-01', '2026-12-13'), ['2026-11-30', '2026-12-07'])
  assert.equal(shiftYears('2026-05-20', -1), '2025-05-20')
  assert.equal(shiftYears('2028-02-29', -1), '2027-02-28')
  assert.ok(isValidDay('2026-02-28'))
  assert.ok(!isValidDay('2026-02-30'))
  assert.ok(!isValidDay('20260228'))
})

test('an alert closed by the backfill is only possibly in effect months later', () => {
  // Yosemite's three-day February closure was listed as posted on July 4.
  const [closure] = groupAlerts([
    { ...row('9', 'feb', '2026-02-19T15:00:00Z', 'Closed until Saturday', false), removed_at: '2026-12-13T23:45:00+00:00' },
  ])
  const july = inEffectDuring([closure], '2026-07-04', '2026-07-04', NOW)
  assert.deepEqual(july.map((x) => x.certain), [false])
})

test('durations are minimums until a removal is observed', () => {
  assert.equal(durationLabel(12, true), '12d')
  assert.equal(durationLabel(12, false), '12d+')
  assert.equal(durationLabel(0, false), '?')
})
