import { test } from 'node:test'
import assert from 'node:assert/strict'
import { causeOf, isHolidayNotice } from '../lib/causes'

test('reads the cause from the title before the text', () => {
  assert.equal(causeOf('Extreme Heat Warning in Effect', 'Smoke may also be present.'), 'heat')
  assert.equal(causeOf('Park Auditorium Closed Until Further Notice', 'Damaged in recent storms.'), 'storm')
  assert.equal(causeOf('Winter Storm Weekend Closures', null), 'snow')
  assert.equal(causeOf('Signal Hill Trail closure due to aggressive bees', ''), 'animal')
  assert.equal(causeOf('Restrooms Temporarily Closed', 'Water service is unavailable.'), 'other')
})

test('is not fooled by places named after animals and weather', () => {
  for (const title of [
    'Hurricane Ridge Road Status',
    'Expect Delays - Sleeping Bear Marathon',
    'Bear Lake Road Construction',
    'Moose-Wilson Road paving',
    'Fire Island ferry schedule',
    'Shark Valley tram tours',
    'Bear with us while we repave',
  ]) {
    assert.equal(causeOf(title, ''), 'other', title)
  }
})

test('a holiday closure is about the holiday, whatever else it says', () => {
  assert.ok(isHolidayNotice('Park closed for New Year’s Day'))
  assert.equal(causeOf('Closed Christmas Day', 'Trails may be icy.'), 'other')
})
