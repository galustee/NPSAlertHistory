import test from 'node:test'
import assert from 'node:assert/strict'
import type { AlertRecord } from '../lib/alert-history'
import {
  computeCategoryTransitions,
  computeHazardGeography,
  computeParkBehavior,
  computeParkDossier,
  computeSystemPulse,
  type AnalyticsAlertInput,
} from '../lib/analytics'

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

test('computeSystemPulse builds daily series and detects non-adjacent multi-park shockwaves', () => {
  const alerts: AnalyticsAlertInput[] = [
    // Storm spike on 2026-01-15 across 3 parks
    {
      parkCode: 'blri',
      parkName: 'Blue Ridge Parkway',
      npsAlertId: '1',
      title: 'Winter storm snow closure',
      category: 'Park Closure',
      isActive: true,
      firstSeenAt: '2026-01-15T15:00:00Z',
      latestSeenAt: '2026-01-15T15:00:00Z',
      versionCount: 2,
      firstNpsDate: '2026-01-15',
    },
    {
      parkCode: 'shen',
      parkName: 'Shenandoah National Park',
      npsAlertId: '2',
      title: 'Winter storm ice hazard',
      category: 'Danger',
      isActive: true,
      firstSeenAt: '2026-01-15T16:00:00Z',
      latestSeenAt: '2026-01-15T16:00:00Z',
      versionCount: 1,
      firstNpsDate: '2026-01-15',
    },
    {
      parkCode: 'grsm',
      parkName: 'Great Smoky Mountains',
      npsAlertId: '3',
      title: 'Winter storm power outage',
      category: 'Park Closure',
      isActive: false,
      firstSeenAt: '2026-01-15T18:00:00Z',
      latestSeenAt: '2026-01-16T12:00:00Z',
      versionCount: 1,
      firstNpsDate: '2026-01-15',
    },
    // Adjacent day (2026-01-16) should be suppressed from duplicating the same shockwave
    {
      parkCode: 'blri',
      parkName: 'Blue Ridge Parkway',
      npsAlertId: '4',
      title: 'Aftermath snow cleanup',
      category: 'Caution',
      isActive: false,
      firstSeenAt: '2026-01-16T15:00:00Z',
      latestSeenAt: '2026-01-16T15:00:00Z',
      versionCount: 1,
      firstNpsDate: '2026-01-16',
    },
    {
      parkCode: 'shen',
      parkName: 'Shenandoah National Park',
      npsAlertId: '5',
      title: 'Aftermath ice cleanup',
      category: 'Caution',
      isActive: false,
      firstSeenAt: '2026-01-16T16:00:00Z',
      latestSeenAt: '2026-01-16T16:00:00Z',
      versionCount: 1,
      firstNpsDate: '2026-01-16',
    },
  ]

  const pulse = computeSystemPulse(alerts, '2026-01-20T18:00:00Z')
  assert.equal(pulse.startDay, '2026-01-02')
  assert.equal(pulse.endDay, '2026-01-20')
  assert.equal(pulse.totalPosted, 5)
  assert.equal(pulse.totalSevere, 3)
  assert.equal(pulse.shockwaves.length, 1)
  assert.equal(pulse.shockwaves[0].day, '2026-01-15')
  assert.equal(pulse.shockwaves[0].parkCount, 3)
  assert.ok(pulse.shockwaves[0].topTerms.includes('winter'))
  assert.ok(pulse.shockwaves[0].topTerms.includes('storm'))
})

test('computeParkBehavior calculates volume, edit churn, severity share, and medians', () => {
  const alerts: AnalyticsAlertInput[] = [
    {
      parkCode: 'yose',
      parkName: 'Yosemite',
      npsAlertId: '1',
      title: 'Closure',
      category: 'Park Closure',
      isActive: true,
      firstSeenAt: '2026-01-10T12:00:00Z',
      latestSeenAt: '2026-02-01T12:00:00Z',
      versionCount: 6,
      firstNpsDate: '2026-01-10',
    },
    {
      parkCode: 'yose',
      parkName: 'Yosemite',
      npsAlertId: '2',
      title: 'Info',
      category: 'Information',
      isActive: true,
      firstSeenAt: '2026-12-01T12:00:00Z',
      latestSeenAt: '2026-12-10T12:00:00Z',
      versionCount: 2,
      firstNpsDate: '2026-12-01',
    },
    {
      parkCode: 'acad',
      parkName: 'Acadia',
      npsAlertId: '3',
      title: 'Caution',
      category: 'Caution',
      isActive: false,
      firstSeenAt: '2026-05-01T12:00:00Z',
      latestSeenAt: '2026-05-02T12:00:00Z',
      versionCount: 1,
      firstNpsDate: '2026-05-01',
    },
  ]

  const behavior = computeParkBehavior(
    alerts,
    [
      { code: 'yose', name: 'Yosemite National Park', group: 'National Park' },
      { code: 'acad', name: 'Acadia National Park', group: 'National Park' },
    ],
    '2026-12-14T12:00:00Z'
  )

  const yose = behavior.points.find((p) => p.code === 'yose')!
  assert.equal(yose.alerts, 2)
  assert.equal(yose.versionsPerAlert, 4)
  assert.equal(yose.severeShare, 0.5)
  assert.equal(yose.staleActiveShare, 0.5)
})

test('computeCategoryTransitions counts escalations and downgrades with exact version numbers', () => {
  const parkById = new Map([['p1', { code: 'yose', name: 'Yosemite National Park' }]])
  // versions array is newest-first: v3 (Caution) <- v2 (Park Closure) <- v1 (Information)
  const records: AlertRecord[] = [
    makeRecord({
      npsAlertId: 'a1',
      parkId: 'p1',
      versions: [
        {
          id: 'v3',
          title: 'Road reopened with caution',
          description: 'Drive carefully.',
          category: 'Caution',
          url: null,
          npsDate: '2026-04-03',
          seenAt: '2026-04-03T12:00:00Z',
        },
        {
          id: 'v2',
          title: 'Road closed due to rockfall',
          description: 'Full closure.',
          category: 'Park Closure',
          url: null,
          npsDate: '2026-04-02',
          seenAt: '2026-04-02T12:00:00Z',
        },
        {
          id: 'v1',
          title: 'Rockfall monitoring',
          description: 'Minor debris.',
          category: 'Information',
          url: null,
          npsDate: '2026-04-01',
          seenAt: '2026-04-01T12:00:00Z',
        },
      ],
    }),
  ]

  const tx = computeCategoryTransitions(records, parkById)
  assert.equal(tx.escalations, 1)
  assert.equal(tx.downgrades, 1)
  assert.equal(tx.totalTransitions, 2)
  assert.equal(tx.examples['info->closure'][0].versionNumber, 2)
  assert.equal(tx.examples['closure->caution'][0].versionNumber, 3)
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
