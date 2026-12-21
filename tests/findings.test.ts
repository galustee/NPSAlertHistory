import { test } from 'node:test'
import assert from 'node:assert/strict'
import type { DailyPulseCell, ParkBehaviorPoint } from '../lib/analytics'
import type { ActiveAgePoint } from '../lib/data-science'
import { activeAgeFinding, busiestDayFinding, parkShareFinding, peakSeason, seasonFinding, upSince } from '../lib/findings'

const day = (d: string, total: number, parks: number): DailyPulseCell => ({ day: d, total, parks, severe: 0, severeParks: 0 })

test('busiestDayFinding names the day with the most alerts, not the most parks', () => {
  const days = [day('2026-01-09', 56, 60), day('2026-01-24', 77, 55), day('2026-07-01', 27, 25)]
  assert.equal(busiestDayFinding(days), 'The busiest day was January 24, 2026, when 55 parks posted 77 alerts')
})

test('busiestDayFinding makes no claim from one park or an empty record', () => {
  assert.equal(busiestDayFinding([day('2026-01-09', 4, 1)]), null)
  assert.equal(busiestDayFinding([]), null)
})

const age = (daysLive: number, category: ActiveAgePoint['category'] = 'closure') => ({ daysLive, category }) as ActiveAgePoint

test('activeAgeFinding counts from 180 days and leaves out uncategorised alerts', () => {
  assert.equal(
    activeAgeFinding([age(180), age(400), age(179), age(900, 'other')]),
    '67% of the alerts posted now have been up for more than six months'
  )
  assert.equal(activeAgeFinding([age(10)]), null)
})

test('upSince turns an age into a date', () => {
  assert.equal(upSince(365, '2026-12-21T12:00:00Z'), 'December 21, 2025')
})

const months = Array.from({ length: 12 }, (_, i) => `2026-${String(i + 1).padStart(2, '0')}`)
const inMonths = (hits: Record<number, number>) => months.map((_, i) => hits[i + 1] ?? 0)

test('peakSeason puts December with January and refuses a tie', () => {
  assert.equal(peakSeason(months, inMonths({ 1: 3, 12: 3, 7: 5 })), 'winter')
  assert.equal(peakSeason(months, inMonths({ 1: 5, 7: 5 })), null)
  assert.equal(peakSeason(months, inMonths({})), null)
})

test('seasonFinding groups topics by their peak season', () => {
  const rows = [
    { label: 'Heat', byMonth: inMonths({ 7: 9 }) },
    { label: 'Snow', byMonth: inMonths({ 1: 9 }) },
    { label: 'Ice', byMonth: inMonths({ 2: 9 }) },
    { label: 'Fire', byMonth: inMonths({ 6: 9 }) },
    { label: 'Smoke', byMonth: inMonths({ 8: 9 }) },
    { label: 'Flooding', byMonth: inMonths({ 10: 9 }) },
    { label: 'Construction', byMonth: inMonths({ 4: 90 }) },
  ]
  assert.equal(
    seasonFinding(months, rows),
    'Snow and ice alerts peak in winter; fire, smoke and heat in summer; flooding in fall'
  )
  assert.equal(seasonFinding(months, rows.slice(1, 3)), null)
})

const park = (code: string, name: string, alerts: number, severeAlerts: number) =>
  ({ code, name, alerts, severeAlerts, severeShare: severeAlerts / alerts }) as ParkBehaviorPoint

test('parkShareFinding names the park with the most closures and danger alerts among those above the range', () => {
  const points = [park('grsm', 'Great Smoky Mountains National Park', 57, 53), park('aaaa', 'Small Site', 4, 4)]
  assert.equal(
    parkShareFinding(points, 0.49, { grsm: 'above', aaaa: 'above' }),
    '93% of Great Smoky Mountains alerts are closures or danger warnings, against 49% across all parks'
  )
  assert.equal(parkShareFinding(points, 0.49, { grsm: 'within', aaaa: 'within' }), null)
})
