import assert from 'node:assert/strict'
import { test } from 'node:test'
import { foldName, placeName, tidyParkName } from '../lib/park-names'

test('fixes the capitals the NPS API gives small words', () => {
  assert.equal(tidyParkName('Craters Of The Moon National Monument & Preserve'), 'Craters of the Moon National Monument & Preserve')
  assert.equal(tidyParkName('The White House and President\'s Park'), 'The White House and President\'s Park')
  assert.equal(tidyParkName('Hawaiʻi Volcanoes National Park'), 'Hawai‘i Volcanoes National Park')
})

test('drops the designation but keeps the word that names a trail or river', () => {
  assert.equal(placeName('Padre Island National Seashore'), 'Padre Island')
  assert.equal(placeName('Sequoia & Kings Canyon National Parks'), 'Sequoia & Kings Canyon')
  assert.equal(placeName('Appalachian National Scenic Trail'), 'Appalachian Trail')
  assert.equal(placeName('National Mall and Memorial Parks'), 'National Mall and Memorial Parks')
  assert.equal(placeName('Rock Creek Park'), 'Rock Creek Park')
})

test('searching without accents or okinas still matches', () => {
  assert.ok(foldName('Hawai‘i Volcanoes National Park').includes('hawaii'))
  assert.ok(foldName('Haleakalā National Park').includes('haleakala'))
  assert.ok(foldName("Bent's Old Fort").includes('bents'))
})
