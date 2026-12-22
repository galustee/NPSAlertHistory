import { test } from 'node:test'
import assert from 'node:assert/strict'
import { MAP_HEIGHT, MAP_WIDTH, projectPark } from '../lib/park-map'

test('places parks on the Albers USA map, Alaska and Hawaii included', () => {
  for (const at of [{ lat: 44.34, lon: -68.27 }, { lat: 63.3, lon: -150.5 }, { lat: 20.7, lon: -156.2 }]) {
    const xy = projectPark(at)
    assert.ok(xy)
    assert.ok(xy[0] >= 0 && xy[0] <= MAP_WIDTH && xy[1] >= 0 && xy[1] <= MAP_HEIGHT)
  }
})

test('leaves off places the map does not show', () => {
  assert.equal(projectPark({ lat: 18.47, lon: -66.12 }), null) // San Juan
  assert.equal(projectPark({ lat: 13.4, lon: 144.7 }), null) // Guam
})
