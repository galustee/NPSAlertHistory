import { test } from 'node:test'
import assert from 'node:assert/strict'
import { dayKey, formatInstant, formatNpsDate, npsDateIso } from '../lib/time'

test('NPS dates stored as midnight UTC keep their calendar date', () => {
  // Formatted naively in US time this would read Mar 3.
  assert.equal(formatNpsDate('2026-03-04T00:00:00'), 'Mar 4, 2026')
  assert.equal(formatNpsDate('2026-03-04T00:00:00+00:00'), 'Mar 4, 2026')
  assert.equal(formatNpsDate('2026-03-04'), 'Mar 4, 2026')
  assert.equal(npsDateIso('2026-03-04T00:00:00'), '2026-03-04')
})

test('NPS dates never include a time', () => {
  assert.doesNotMatch(formatNpsDate('2026-12-12T00:00:00'), /\d:\d\d/)
})

test('observed instants carry a time zone', () => {
  const s = formatInstant('2026-12-12T16:00:41Z')
  assert.match(s, /Dec 12, 2026/)
  assert.match(s, /11:00/)
  assert.match(s, /EST/)
  assert.match(formatInstant('2026-12-12T16:00:41Z', 'America/Los_Angeles'), /8:00.*PST/)
})

test('day keys follow the display time zone', () => {
  // 03:00 UTC on Dec 13 is still Dec 12 in New York.
  assert.equal(dayKey('2026-12-13T03:00:00Z'), '2026-12-12')
})
