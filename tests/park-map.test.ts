import { test } from 'node:test'
import assert from 'node:assert/strict'
import { monthsBetween, parkMapData, projectPark } from '../lib/park-map'
import type { AlertSummary, ParkSummary } from '../lib/queries'

test('monthsBetween crosses a year', () => {
  assert.deepEqual(monthsBetween('2026-11', '2027-02'), ['2026-11', '2026-12', '2027-01', '2027-02'])
})

test('projectPark places Yosemite and leaves out Puerto Rico', () => {
  const yose = projectPark({ lat: 37.85, lon: -119.56 })
  assert.ok(yose && yose[0] > 0 && yose[0] < 975 && yose[1] > 0 && yose[1] < 610)
  assert.equal(projectPark({ lat: 18.47, lon: -66.12 }), null)
})

const park = (code: string, activeAlerts: number): ParkSummary => ({ code, name: code, designation: null, group: 'Other', activeAlerts, lastChangeAt: null })
const alert = (parkCode: string, firstSeenAt: string): AlertSummary => ({
  parkCode, parkName: parkCode, npsAlertId: parkCode + firstSeenAt, title: 't', category: 'Caution',
  isActive: true, firstSeenAt, latestSeenAt: firstSeenAt, versionCount: 1,
})

test('parkMapData counts new alerts by month and skips the first day', () => {
  const data = parkMapData(
    [park('yose', 2), park('viis', 1), park('zion', 0)],
    [alert('yose', '2026-01-03T12:00:00Z'), alert('yose', '2026-02-10T12:00:00Z'), alert('viis', '2026-03-01T12:00:00Z')],
    new Map([['yose', { lat: 37.85, lon: -119.56 }], ['viis', { lat: 18.34, lon: -64.73 }]]),
    '2026-03-15T00:00:00Z'
  )
  assert.deepEqual(data.months, ['2026-01', '2026-02', '2026-03'])
  assert.deepEqual(data.parks.map((p) => [p.code, p.newByMonth, p.xy === null]), [
    ['yose', [0, 1, 0], false],
    ['viis', [0, 0, 1], true],
  ])
})
