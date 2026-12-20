import test from 'node:test'
import assert from 'node:assert/strict'
import { aggregatePollRunsByDay, dailyCoverageSeries, summarizeMonthlyCoverage } from '../lib/coverage'
import {
  circularPeakMonth,
  computeActiveAgePoints,
  computeActiveStockSeries,
  computeExactSurvivalCurves,
  computeLatSeasonalityFromHazardGeo,
  computePostedSeries,
  computeSurvivalCurves,
  computeWilsonFunnel,
  extractVolatileAlerts,
  filterPostedExplorer,
  segmentSpanByCategory,
  wilsonInterval,
} from '../lib/data-science'
import type { AlertRecord } from '../lib/alert-history'
import type { ParkBehaviorPoint } from '../lib/analytics'

test('circularPeakMonth wraps cleanly across Dec-Jan boundary and handles zero vector', () => {
  assert.equal(circularPeakMonth([0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]), null)
  const summer = circularPeakMonth([0, 0, 0, 0, 0, 10, 10, 0, 0, 0, 0, 0])!
  assert.ok(Math.abs(summer - 5.5) < 0.05, `expected ~5.5, got ${summer}`)
  const winter = circularPeakMonth([10, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 10])!
  assert.ok(winter > 11.4 || winter < 0.6, `expected near Dec/Jan wrap, got ${winter}`)
})

test('dailyCoverageSeries marks inferred, github, and unlogged days accurately', () => {
  const sample = {
    first: '2026-03-05',
    last: '2026-03-06',
    runs: {
      '2026-03-05': [10, 0] as [number, number],
      '2026-03-06': [12, 1] as [number, number],
    },
  }
  const s = dailyCoverageSeries('2026-03-04', '2026-03-07', sample)
  assert.deepEqual(
    s.map((c) => [c.day, c.ok, c.fail, c.era]),
    [
      ['2026-03-04', 0, 0, 'inferred'],
      ['2026-03-05', 10, 0, 'github'],
      ['2026-03-06', 12, 1, 'github'],
      ['2026-03-07', 0, 0, 'unlogged'],
    ]
  )
  const m = summarizeMonthlyCoverage(s)
  assert.equal(m.length, 1)
  assert.equal(m[0].ok, 22)
  assert.equal(m[0].fail, 1)
  assert.equal(m[0].meanPerDay, 11)
})

test('computeActiveStockSeries tracks concurrent stock, pre-record alerts, and exact vs unrecorded removals', () => {
  const alerts = [
    {
      parkCode: 'yose',
      parkName: 'Yosemite',
      npsAlertId: 'pre',
      title: 'Pre-record closure',
      category: 'Park Closure',
      isActive: true,
      firstSeenAt: '2026-01-03T12:00:00Z',
      latestSeenAt: '2026-01-03T12:00:00Z',
      removedAt: null,
      versionCount: 1,
      firstNpsDate: '2025-12-10',
    },
    {
      parkCode: 'mora',
      parkName: 'Mount Rainier',
      npsAlertId: 'exact',
      title: 'Exact removed alert',
      category: 'Danger',
      isActive: false,
      firstSeenAt: '2026-01-04T12:00:00Z',
      latestSeenAt: '2026-01-05T12:00:00Z',
      removedAt: '2026-01-06T12:00:00Z',
      versionCount: 1,
      firstNpsDate: '2026-01-04',
    },
    {
      parkCode: 'acad',
      parkName: 'Acadia',
      npsAlertId: 'era1',
      title: 'Era 1 unrecorded end',
      category: 'Caution',
      isActive: false,
      firstSeenAt: '2026-01-05T12:00:00Z',
      latestSeenAt: '2026-01-06T12:00:00Z',
      removedAt: null,
      versionCount: 1,
      firstNpsDate: '2026-01-05',
    },
  ]
  const stock = computeActiveStockSeries(alerts, '2026-01-08T12:00:00Z')
  assert.equal(stock.preRecordCount, 1)
  assert.equal(stock.exactRemovalCount, 1)
  assert.equal(stock.unrecordedEndCount, 1)
  const d05 = stock.days.find((d) => d.day === '2026-01-05')!
  assert.equal(d05.total, 3)
  assert.equal(d05.closure, 1)
  assert.equal(d05.danger, 1)
  assert.equal(d05.caution, 1)
  assert.equal(d05.posted, 1)
  const d07 = stock.days.find((d) => d.day === '2026-01-07')!
  assert.equal(d07.total, 1)
})

test('computeSurvivalCurves excludes left-censored alerts and computes median half-life', () => {
  const alerts = [
    // Left-censored pre-record alert must be excluded
    {
      parkCode: 'yose', parkName: 'Yosemite', npsAlertId: 'old', title: 'Old', category: 'Park Closure',
      isActive: true, firstSeenAt: '2026-01-03T12:00:00Z', latestSeenAt: '2026-01-03T12:00:00Z',
      removedAt: null, versionCount: 1, firstNpsDate: '2025-11-01',
    },
    // 4 Danger alerts: removed at 5d, 10d, 20d, still active at 30d
    {
      parkCode: 'a', parkName: 'A', npsAlertId: 'd1', title: 'd1', category: 'Danger',
      isActive: false, firstSeenAt: '2026-03-01T12:00:00Z', latestSeenAt: '2026-03-06T12:00:00Z',
      removedAt: '2026-03-06T12:00:00Z', versionCount: 1, firstNpsDate: '2026-03-01',
    },
    {
      parkCode: 'a', parkName: 'A', npsAlertId: 'd2', title: 'd2', category: 'Danger',
      isActive: false, firstSeenAt: '2026-03-01T12:00:00Z', latestSeenAt: '2026-03-11T12:00:00Z',
      removedAt: '2026-03-11T12:00:00Z', versionCount: 1, firstNpsDate: '2026-03-01',
    },
    {
      parkCode: 'a', parkName: 'A', npsAlertId: 'd3', title: 'd3', category: 'Danger',
      isActive: false, firstSeenAt: '2026-03-01T12:00:00Z', latestSeenAt: '2026-03-21T12:00:00Z',
      removedAt: '2026-03-21T12:00:00Z', versionCount: 1, firstNpsDate: '2026-03-01',
    },
    {
      parkCode: 'a', parkName: 'A', npsAlertId: 'd4', title: 'd4', category: 'Danger',
      isActive: true, firstSeenAt: '2026-03-01T12:00:00Z', latestSeenAt: '2026-03-31T12:00:00Z',
      removedAt: null, versionCount: 1, firstNpsDate: '2026-03-01',
    },
  ]

  const res = computeSurvivalCurves(alerts, '2026-03-31T12:00:00Z')
  assert.equal(res.excludedLeftCensored, 1)
  assert.equal(res.exactRemovedCount, 3)
  assert.equal(res.stillActiveCount, 1)
  const danger = res.curves.find((c) => c.category === 'danger')!
  assert.equal(danger.n, 4)
  assert.equal(danger.events, 3)
  assert.equal(danger.rightCensored, 1)
  assert.equal(danger.medianDays, 10)
  const last = danger.points[danger.points.length - 1]
  assert.ok(Math.abs(last.survival - 0.25) < 0.001)
})

test('wilsonInterval and computeWilsonFunnel flag true high-n outliers over small-n noise', () => {
  const ciSmall = wilsonInterval(0.4, 3)
  const ciLarge = wilsonInterval(0.4, 100)
  assert.ok(ciSmall.high - ciSmall.low > ciLarge.high - ciLarge.low)

  const pts: ParkBehaviorPoint[] = [
    { code: 'tiny', name: 'Tiny', group: 'Other', alerts: 3, versions: 3, versionsPerAlert: 1, active: 1, severeAlerts: 2, severeShare: 0.667, staleActiveShare: 0 },
    { code: 'huge', name: 'Huge', group: 'National Park', alerts: 100, versions: 120, versionsPerAlert: 1.2, active: 20, severeAlerts: 80, severeShare: 0.8, staleActiveShare: 0.1 },
    { code: 'base', name: 'Base', group: 'National Park', alerts: 100, versions: 100, versionsPerAlert: 1, active: 10, severeAlerts: 20, severeShare: 0.2, staleActiveShare: 0 },
  ]
  const funnel = computeWilsonFunnel(pts)
  assert.equal(funnel.statusByCode.huge, 'above')
  assert.equal(funnel.statusByCode.base, 'below')
  assert.equal(funnel.statusByCode.tiny, 'within')
})

test('computeActiveAgePoints separates pre-record left-censored active alerts', () => {
  const res = computeActiveAgePoints(
    [
      {
        parkCode: 'yose', parkName: 'Yosemite', npsAlertId: 'old', title: 'Old', category: 'Park Closure',
        isActive: true, firstSeenAt: '2026-01-03T12:00:00Z', latestSeenAt: '2026-02-01T12:00:00Z',
        versionCount: 2, firstNpsDate: '2025-10-01',
      },
      {
        parkCode: 'mora', parkName: 'Rainier', npsAlertId: 'new', title: 'New', category: 'Caution',
        isActive: true, firstSeenAt: '2026-12-01T12:00:00Z', latestSeenAt: '2026-12-10T12:00:00Z',
        versionCount: 2, firstNpsDate: '2026-12-01',
      },
      {
        parkCode: 'acad', parkName: 'Acadia', npsAlertId: 'gone', title: 'Gone', category: 'Info',
        isActive: false, firstSeenAt: '2026-12-01T12:00:00Z', latestSeenAt: '2026-12-02T12:00:00Z',
        versionCount: 1, firstNpsDate: '2026-12-01',
      },
    ],
    '2026-12-15T12:00:00Z'
  )
  assert.equal(res.points.length, 2)
  assert.equal(res.preRecordCount, 1)
  assert.equal(res.points.find((p) => p.npsAlertId === 'new')?.daysLive, 14)
  assert.equal(res.points.find((p) => p.npsAlertId === 'new')?.daysUnchanged, 5)
})

test('computeLatSeasonalityFromHazardGeo normalizes by parks in each latitude band', () => {
  const data = computeLatSeasonalityFromHazardGeo(
    {
      months: ['2026-01', '2026-07'],
      rows: [
        {
          label: 'Snow',
          search: 'snow',
          totalAlerts: 2,
          byMonth: [2, 0],
          parks: [
            { code: 'mora', byMonth: [2, 0] },
          ],
        },
      ],
    },
    ['mora', 'olym', 'ever'],
    new Map([
      ['mora', 46.85],
      ['olym', 47.8],
      ['ever', 25.3],
    ])
  )
  assert.equal(data.bands.length, 2)
  assert.equal(data.bands[0].key, 'n45_50')
  assert.equal(data.bands[0].parkCount, 2)
  assert.equal(data.panels[0].prevalence[0][0], 0.5) // 1 of 2 parks in 45-50N band
  assert.equal(data.panels[0].prevalence[1][0], 0)
})

test('segmentSpanByCategory splits bar cleanly across mid-lifespan category changes', () => {
  const versions = [
    { id: 'v3', title: 't', description: 'd', category: 'Caution', url: null, npsDate: null, seenAt: '2026-03-10T12:00:00Z' },
    { id: 'v2', title: 't', description: 'd', category: 'Park Closure', url: null, npsDate: null, seenAt: '2026-03-05T12:00:00Z' },
    { id: 'v1', title: 't', description: 'd', category: 'Caution', url: null, npsDate: null, seenAt: '2026-03-01T12:00:00Z' },
  ]
  const segs = segmentSpanByCategory(versions, {
    start: '2026-03-01T12:00:00Z',
    end: '2026-03-15T12:00:00Z',
    ongoing: true,
    endKnown: true,
    startCensored: false,
  })
  assert.deepEqual(
    segs.map((s) => s.category),
    ['caution', 'closure', 'caution']
  )
  assert.equal(segs[0].startMs, Date.parse('2026-03-01T12:00:00Z'))
  assert.equal(segs[1].startMs, Date.parse('2026-03-05T12:00:00Z'))
  assert.equal(segs[2].endMs, Date.parse('2026-03-15T12:00:00Z'))
})

test('extractVolatileAlerts counts category changes and edit ticks oldest-first', () => {
  const rec: AlertRecord = {
    npsAlertId: 'a1',
    parkId: 'p1',
    isActive: true,
    removedAt: null,
    firstSeenAt: '2026-03-01T12:00:00Z',
    current: { id: 'v3', title: 'Road Closed', description: 'Closed due to snow', category: 'Park Closure', url: null, npsDate: null, seenAt: '2026-03-05T12:00:00Z' },
    versions: [
      { id: 'v3', title: 'Road Closed', description: 'Closed due to snow', category: 'Park Closure', url: null, npsDate: null, seenAt: '2026-03-05T12:00:00Z' },
      { id: 'v2', title: 'Road Open', description: 'Chains required', category: 'Caution', url: null, npsDate: null, seenAt: '2026-03-03T12:00:00Z' },
      { id: 'v1', title: 'Road Open', description: 'Dry pavement', category: 'Caution', url: null, npsDate: null, seenAt: '2026-03-01T12:00:00Z' },
    ],
  }
  const res = extractVolatileAlerts([rec], new Map([['p1', { code: 'mora', name: 'Mount Rainier' }]]), 5)
  assert.equal(res.length, 1)
  assert.equal(res[0].versionCount, 3)
  assert.equal(res[0].categoryChanges, 1)
  assert.equal(res[0].ticks[0].n, 1)
  assert.equal(res[0].ticks[2].catChanged, true)
})

test('aggregatePollRunsByDay skips inferred/running/skipped runs and marks era2 days', () => {
  const agg = aggregatePollRunsByDay(
    [
      { started_at: '2026-12-14T10:00:00Z', status: 'ok', era: 'era2', inferred: false },
      { started_at: '2026-12-14T10:15:00Z', status: 'failed', era: 'era2', inferred: false },
      { started_at: '2026-12-14T10:30:00Z', status: 'skipped', era: 'era2', inferred: false },
      { started_at: '2026-12-14T10:45:00Z', status: 'running', era: 'era2', inferred: false },
      { started_at: '2026-02-01T10:00:00Z', status: 'ok', era: 'legacy', inferred: true },
      { started_at: '2026-12-13T10:00:00Z', status: 'ok', era: 'legacy', inferred: false },
    ],
    (iso) => iso.slice(0, 10)
  )
  assert.deepEqual(agg, {
    '2026-12-14': { ok: 1, fail: 1, era: 'era2' },
    '2026-12-13': { ok: 1, fail: 0, era: 'github' },
  })
})

test('computePostedSeries excludes pre-record alerts and computeExactSurvivalCurves drops unrecorded Era-1 ends', () => {
  const alerts = [
    {
      parkCode: 'okc', parkName: 'OKC', npsAlertId: 'pre', title: 'Old', category: 'Information',
      isActive: true, firstSeenAt: '2026-01-03T12:00:00Z', latestSeenAt: '2026-01-03T12:00:00Z',
      removedAt: null, versionCount: 1, firstNpsDate: '2025-11-01',
    },
    {
      parkCode: 'gett', parkName: 'Gettysburg', npsAlertId: 'era1-gone', title: 'Unrecorded end', category: 'Caution',
      isActive: false, firstSeenAt: '2026-08-20T12:00:00Z', latestSeenAt: '2026-08-20T12:00:00Z',
      removedAt: null, versionCount: 1, firstNpsDate: '2026-08-20',
    },
    {
      parkCode: 'mora', parkName: 'Rainier', npsAlertId: 'era2-gone', title: 'Exact end', category: 'Park Closure',
      isActive: false, firstSeenAt: '2026-12-14T12:00:00Z', latestSeenAt: '2026-12-16T12:00:00Z',
      removedAt: '2026-12-18T12:00:00Z', versionCount: 2, firstNpsDate: '2026-12-14',
    },
    {
      parkCode: 'yose', parkName: 'Yosemite', npsAlertId: 'live', title: 'Still up', category: 'Danger',
      isActive: true, firstSeenAt: '2026-12-15T12:00:00Z', latestSeenAt: '2026-12-15T12:00:00Z',
      removedAt: null, versionCount: 1, firstNpsDate: '2026-12-15',
    },
  ]

  const posted = computePostedSeries(alerts, '2026-12-20T12:00:00Z')
  assert.equal(posted.totalPosted, 3)
  assert.equal(posted.preRecordCount, 1)
  assert.equal(posted.exactRemovedCount, 1)
  assert.equal(posted.parksHit, 3)
  assert.equal(posted.byCategory.caution, 1)

  const surv = computeExactSurvivalCurves(alerts, '2026-12-20T12:00:00Z')
  assert.equal(surv.excludedLeftCensored, 1)
  assert.equal(surv.unrecordedEndCount, 1)
  assert.equal(surv.exactRemovedCount, 1)
  assert.equal(surv.stillActiveCount, 1)
  assert.equal(surv.curves.find((c) => c.category === 'caution')?.n, 0)
  assert.equal(surv.curves.find((c) => c.category === 'closure')?.medianDays, 4)
})

test('filterPostedExplorer cross-filters by date window, category, and park', () => {
  const data = {
    parks: [
      { code: 'yose', name: 'Yosemite National Park', x: 120, y: 260, states: 'CA' },
      { code: 'mora', name: 'Mount Rainier National Park', x: 110, y: 80, states: 'WA' },
    ],
    items: [
      [0, '66925b3a', '2026-01-24', 0, 3, 'Tioga Road closed'] as [number, string, string, number, number, string],
      [0, 'a1b2c3d4', '2026-07-01', 1, 2, 'Extreme heat warning'] as [number, string, string, number, number, string],
      [1, 'e5f6a7b8', '2026-01-24', 0, 5, 'Paradise Road closed'] as [number, string, string, number, number, string],
      [1, 'c9d0e1f2', '2026-01-25', 3, 1, 'Visitor center hours'] as [number, string, string, number, number, string],
    ],
  }

  const jan = filterPostedExplorer(data, { from: '2026-01-24', to: '2026-01-25' })
  assert.equal(jan.total, 3)
  assert.equal(jan.parkCount, 2)
  assert.deepEqual(jan.byCategory, { closure: 2, danger: 0, caution: 0, info: 1 })
  assert.equal(jan.parks[0].code, 'mora')
  assert.equal(jan.parks[0].count, 2)

  const janClosures = filterPostedExplorer(data, { from: '2026-01-24', to: '2026-01-25', cat: 'closure' })
  assert.equal(janClosures.total, 2)
  assert.deepEqual(janClosures.byCategory, { closure: 2, danger: 0, caution: 0, info: 1 })

  const yose = filterPostedExplorer(data, { park: 'YOSE' })
  assert.equal(yose.total, 2)
  assert.equal(yose.parkCount, 1)
  assert.equal(yose.items[0].parkCode, 'yose')
})

