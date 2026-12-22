import { test } from 'node:test'
import assert from 'node:assert/strict'
import { arrangePostings, arrangeRewordings } from '../lib/day'
import type { DayPosting, DayRewording } from '../lib/queries'

const park = (code: string, name = code) => ({ code, name })
const posting = (code: string, title: string, extra: Partial<DayPosting> = {}): DayPosting => ({
  park: park(code),
  npsAlertId: `${code}-${title}`,
  title,
  description: 'Text.',
  category: 'Information',
  cause: 'other',
  ...extra,
})

test('parks that post the same words share one entry, each named once', () => {
  const { notices } = arrangePostings([
    posting('goga', 'King tides'),
    posting('fopo', 'King tides'),
    { ...posting('goga', 'King tides'), npsAlertId: 'again' },
  ])
  assert.equal(notices.length, 1)
  assert.deepEqual(notices[0].parks.map((p) => p.code), ['goga', 'fopo'])
})

test('danger comes first and holiday closures are set apart', () => {
  const { notices, holidays } = arrangePostings([
    posting('a', 'Tours at noon'),
    posting('b', 'Closed Christmas Day', { category: 'Park Closure' }),
    posting('c', 'Thin ice', { category: 'Danger', cause: 'snow' }),
  ])
  assert.deepEqual(notices.map((n) => n.title), ['Thin ice', 'Tours at noon'])
  assert.deepEqual(holidays.map((n) => n.title), ['Closed Christmas Day'])
})

test('rewordings where only a date moved are listed apart from real changes', () => {
  const change = (id: string, before: string, after: string): DayRewording => ({
    park: park(id),
    npsAlertId: id,
    before: { title: 'Road', description: before, category: 'Caution' },
    after: { title: 'Road', description: after, category: 'Caution' },
  })
  const { changed, dates } = arrangeRewordings([
    change('a', 'Closed until December 20.', 'Closed until December 21.'),
    change('b', 'The road is closed.', 'The road is open.'),
  ])
  assert.deepEqual(dates.map((r) => r.npsAlertId), ['a'])
  assert.deepEqual(changed.map((r) => r.npsAlertId), ['b'])
})
