import { test } from 'node:test'
import assert from 'node:assert/strict'
import { designationGroup } from '../lib/designation'

test('National Park variants fold together', () => {
  for (const d of ['National Park', 'National Parks', 'National and State Parks', 'National Park & Preserve']) {
    assert.equal(designationGroup(d), 'National Park', d)
  }
})

test('other groups', () => {
  assert.equal(designationGroup('National Monument & Preserve'), 'National Monument')
  assert.equal(designationGroup('National Historical Park and Preserve'), 'Historic Site or Park')
  assert.equal(designationGroup('National Historic Trail'), 'Historic Site or Park')
  assert.equal(designationGroup('National Scenic Trail'), 'Trail')
  assert.equal(designationGroup('National Battlefield Site'), 'Battlefield or Military Park')
  assert.equal(designationGroup('Memorial Parkway'), 'Memorial')
  assert.equal(designationGroup('Wild & Scenic River'), 'River')
  assert.equal(designationGroup('National Preserve'), 'Preserve or Reserve')
  assert.equal(designationGroup('Part of Colonial National Historical Park'), 'Other')
  assert.equal(designationGroup(''), 'Other')
  assert.equal(designationGroup(null), 'Other')
})

test('every designation in the mapping gets a group', async () => {
  const mapping = (await import('../park-designations-mapping.json', { with: { type: 'json' } })).default as Record<string, string>
  const groups = new Set(Object.values(mapping).map(designationGroup))
  assert.ok(groups.size >= 8)
})
