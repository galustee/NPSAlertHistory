import test from 'node:test'
import assert from 'node:assert/strict'
import type { AlertRecord } from '../lib/alert-history'
import { computeHazardGeography, computeParkDossier } from '../lib/analytics'

function makeRecord(overrides: Partial<AlertRecord> & { npsAlertId: string; parkId: string }): AlertRecord {
  const baseVersion = {
    id: overrides.npsAlertId + '-v1',
    title: 'Tioga Road closed for snow',
    description: 'Heavy snow accumulation on Tioga Road.',
    category: 'Park Closure',
    url: null,
    npsDate: '2026-02-10',
    seenAt: '2026-02-10T16:00:00Z',
  }
  const versions = overrides.versions ?? [baseVersion]
  return {
    npsAlertId: overrides.npsAlertId,
    parkId: overrides.parkId,
    current: versions[0],
    versions,
    firstSeenAt: overrides.firstSeenAt ?? versions[versions.length - 1].seenAt,
    isActive: overrides.isActive ?? true,
    removedAt: overrides.removedAt ?? null,
  }
}

test('computeHazardGeography maps hazards to parks and months while excluding pre-record alerts', () => {
  const parkById = new Map([
    ['p1', { code: 'yose', name: 'Yosemite National Park' }],
    ['p2', { code: 'mora', name: 'Mount Rainier National Park' }],
  ])
  const records: AlertRecord[] = [
    makeRecord({ npsAlertId: 'a1', parkId: 'p1' }),
    makeRecord({
      npsAlertId: 'a2',
      parkId: 'p2',
      versions: [
        {
          id: 'a2-v1',
          title: 'Snow chains required',
          description: 'Snow and ice on Paradise Road.',
          category: 'Caution',
          url: null,
          npsDate: '2026-02-12',
          seenAt: '2026-02-12T15:00:00Z',
        },
      ],
    }),
    // Pre-record alert should be ignored
    makeRecord({
      npsAlertId: 'a-old',
      parkId: 'p1',
      firstSeenAt: '2026-01-03T05:00:00Z',
      versions: [
        {
          id: 'a-old-v1',
          title: 'Old snow notice',
          description: 'Snow from December.',
          category: 'Information',
          url: null,
          npsDate: '2025-12-20',
          seenAt: '2026-01-03T05:00:00Z',
        },
      ],
    }),
  ]

  const geo = computeHazardGeography(records, parkById, ['2026-01', '2026-02', '2026-03'])
  assert.deepEqual(geo.totals, [0, 2, 0])
  const snow = geo.rows.find((r) => r.label === 'Snow')!
  assert.equal(snow.totalAlerts, 2)
  assert.equal(snow.totalParks, 2)
  assert.deepEqual(snow.byMonth, [0, 2, 0])
  assert.equal(snow.parks.length, 2)
})

test('computeParkDossier builds monthly seasonality and top park hazards', () => {
  const records: AlertRecord[] = [
    makeRecord({ npsAlertId: 'a1', parkId: 'p1' }),
    makeRecord({
      npsAlertId: 'a2',
      parkId: 'p1',
      versions: [
        {
          id: 'v2',
          title: 'Bear activity near trailhead',
          description: 'Bear spotted near campground.',
          category: 'Caution',
          url: null,
          npsDate: '2026-06-15',
          seenAt: '2026-06-15T12:00:00Z',
        },
        {
          id: 'v1',
          title: 'Bear warning',
          description: 'Store food properly.',
          category: 'Caution',
          url: null,
          npsDate: '2026-06-14',
          seenAt: '2026-06-14T12:00:00Z',
        },
      ],
    }),
  ]

  const dossier = computeParkDossier(records, '2026-07-01T12:00:00Z')
  assert.equal(dossier.totalVersions, 3)
  assert.equal(dossier.versionsPerAlert, 1.5)
  assert.equal(dossier.severeShare, 50)
  assert.equal(dossier.months.find((m) => m.month === '2026-02')?.severe, 1)
  assert.equal(dossier.months.find((m) => m.month === '2026-06')?.total, 1)
  assert.deepEqual(
    dossier.topHazards.map((h) => h.label).sort(),
    ['Bears', 'Snow']
  )
})
