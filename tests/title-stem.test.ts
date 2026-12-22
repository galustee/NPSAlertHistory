import { test } from 'node:test'
import assert from 'node:assert/strict'
import { titleStem } from '../lib/title-stem'

test('titleStem keeps the recurring part of a status title', () => {
  assert.equal(titleStem('Paradise Road Status: Gate at Longmire CLOSED today'), 'Paradise Road Status')
  assert.equal(titleStem('Tioga Road - Closed for the season'), 'Tioga Road')
  assert.equal(titleStem('Bear activity near campground'), 'Bear activity near campground')
  assert.equal(titleStem('Hurricane Ridge Road Status 4/21/26 8:00 AM'), 'Hurricane Ridge Road Status')
  assert.equal(titleStem('Hurricane Ridge Road CLOSED 5/16/26 7:30 AM'), 'Hurricane Ridge Road CLOSED')
  assert.equal(titleStem('Sept 1: Hoh Rain Forest Road Closed'), 'Hoh Rain Forest Road Closed')
  assert.equal(titleStem('Update: Skyline Drive Closed'), 'Skyline Drive Closed')
})
