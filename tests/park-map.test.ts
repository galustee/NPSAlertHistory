import { test } from 'node:test'
import assert from 'node:assert/strict'
import { historicalParkMapData, parkMapData, projectPark } from '../lib/park-map'
import { monthsBetween } from '../lib/timeline'
import type { AlertSummary, ParkSummary } from '../lib/queries'

test('monthsBetween crosses a year', () => {
  assert.deepEqual(monthsBetween('2026-11', '2027-02'), ['2026-11', '2026-12', '2027-01', '2027-02'])
})

test('projectPark places Yosemite and leaves out Puerto Rico', () => {
  const yose = projectPark({ lat: 37.85, lon: -119.56 })
  assert.ok(yose && yose[0] > 0 && yose[0] < 975 && yose[1] > 0 && yose[1] < 610)
  assert.equal(projectPark({ lat: 18.47, lon: -66.12 }), null)
})

const park = (code: string, activeAlerts: number): ParkSummary => ({
  code,
  name: code,
  designation: null,
  group: 'Other',
  activeAlerts,
  recordedAlerts: activeAlerts,
  severeAlerts: 0,
  totalVersions: activeAlerts,
  lastChangeAt: null,
})
const alert = (parkCode: string, category: string, isActive = true): AlertSummary => ({
  parkCode, parkName: parkCode, npsAlertId: parkCode + category, title: 't', category,
  isActive, firstSeenAt: '2026-02-01T00:00:00Z', latestSeenAt: '2026-02-01T00:00:00Z', versionCount: 1, firstNpsDate: null, editSeenAt: [],
})

test('parkMapData keeps parks with alerts posted now, normalizes codes, and flags system-wide units', () => {
  const data = parkMapData(
    [park('yose', 2), park('viis', 1), park('zion', 0), park('es-es/cham', 1), park('opot', 1)],
    [
      alert('yose', 'Information'),
      alert('yose', 'Danger'),
      alert('yose', 'Park Closure', false),
      alert('viis', 'Caution'),
      alert('es-es/cham', 'Park Closure'),
      alert('opot', 'Park Closure'),
    ],
    new Map([
      ['yose', { lat: 37.85, lon: -119.56 }],
      ['viis', { lat: 18.34, lon: -64.73 }],
      ['cham', { lat: 31.7667, lon: -106.4536 }],
    ])
  )
  assert.deepEqual(
    data.map((p) => [p.code, p.worst, p.xy === null, Boolean(p.systemWide)]),
    [
      ['yose', 'danger', false, false],
      ['viis', 'caution', true, false],
      ['cham', 'closure', false, false],
      ['opot', 'closure', true, true],
    ]
  )
  const yose = data.find((p) => p.code === 'yose')!
  assert.deepEqual(yose.counts, { closure: 0, danger: 1, caution: 0, info: 1, other: 0 })
  assert.deepEqual(
    yose.alerts.map((a) => a.category),
    ['danger', 'info']
  )
})

test('historicalParkMapData buckets Now, 30d, 6m, 1yr, and monthly category counts', () => {
  const mkAlert = (id: string, cat: string, day: string, isActive: boolean): AlertSummary => ({
    parkCode: 'yose',
    parkName: 'Yosemite',
    npsAlertId: id,
    title: id,
    category: cat,
    isActive,
    firstSeenAt: `${day}T15:00:00Z`,
    latestSeenAt: `${day}T15:00:00Z`,
    versionCount: 1,
    firstNpsDate: day,
    editSeenAt: [],
  })

  const ds = historicalParkMapData(
    [park('yose', 1)],
    [
      mkAlert('a-jan', 'Park Closure', '2026-01-15', false),
      mkAlert('a-aug', 'Danger', '2026-08-10', false),
      mkAlert('a-dec', 'Caution', '2026-12-05', true),
    ],
    new Map([['yose', { lat: 37.85, lon: -119.56 }]]),
    '2026-12-14T12:00:00Z',
    '2026-01-02',
    ['2026-01', '2026-08', '2026-12']
  )

  assert.equal(ds.parks.length, 1)
  const y = ds.parks[0]
  assert.deepEqual(y.windows.now, [0, 0, 1, 0])
  assert.deepEqual(y.windows.d30, [0, 0, 1, 0])
  assert.deepEqual(y.windows.m6, [0, 1, 1, 0])
  assert.deepEqual(y.windows.yr1, [1, 1, 1, 0])
  assert.deepEqual(y.byMonth, [
    [1, 0, 0, 0],
    [0, 1, 0, 0],
    [0, 0, 1, 0],
  ])
})
