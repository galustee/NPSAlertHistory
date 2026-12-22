import { test } from 'node:test'
import assert from 'node:assert/strict'
import { placeName, stateNames, unitKind } from '../lib/park-names'

test('splits a park name into the place and what kind of unit it is', () => {
  const cases: [string, string, string | null][] = [
    ['Padre Island National Seashore', 'Padre Island', 'National Seashore'],
    ['Black Canyon Of The Gunnison National Park', 'Black Canyon of the Gunnison', 'National Park'],
    ['Appalachian National Scenic Trail', 'Appalachian Trail', 'National Scenic Trail'],
    ['Natchez Trace Parkway', 'Natchez Trace Parkway', null],
    ['National Mall and Memorial Parks', 'National Mall and Memorial Parks', null],
  ]
  for (const [name, place, kind] of cases) {
    assert.equal(placeName(name), place)
    assert.equal(unitKind(name, null), kind)
  }
})

test('spells out states, and counts them when there are many', () => {
  assert.equal(stateNames('NC,VA'), 'North Carolina, Virginia')
  assert.equal(stateNames('CT,GA,MA,MD,ME'), '5 states')
  assert.equal(stateNames(''), null)
})
