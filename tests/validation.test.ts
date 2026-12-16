import { test } from 'node:test'
import assert from 'node:assert/strict'
import { alertIdSchema, parkCodeSchema, parsePaging, safeExternalUrl } from '../lib/validation'

const paging = (query: string) => parsePaging(new URLSearchParams(query))

test('paging defaults', () => {
  assert.deepEqual(paging(''), { limit: 50, offset: 0 })
})

test('paging clamps limit and offset', () => {
  assert.deepEqual(paging('limit=100000&offset=-5'), { limit: 100, offset: 0 })
  assert.deepEqual(paging('limit=0'), { limit: 1, offset: 0 })
  assert.deepEqual(paging('offset=99999999'), { limit: 50, offset: 10000 })
})

test('paging ignores junk', () => {
  assert.deepEqual(paging('limit=abc&offset=1e400'), { limit: 50, offset: 0 })
  assert.deepEqual(paging('limit=2.5'), { limit: 50, offset: 0 })
})

test('park codes are four lowercase letters', () => {
  assert.ok(parkCodeSchema.safeParse('yose').success)
  for (const bad of ['', 'YOSE', 'yos', 'yosem', 'es-es/cham', "yo'e"]) {
    assert.ok(!parkCodeSchema.safeParse(bad).success, bad)
  }
})

test('alert ids are UUID-like or readable slugs', () => {
  assert.ok(alertIdSchema.safeParse('FFFD3415-3713-473D-A2F9-70E3C53943E1').success)
  assert.ok(alertIdSchema.safeParse('tioga-road-closed-66925b3a').success)
  assert.ok(!alertIdSchema.safeParse('1,2)').success)
  assert.ok(!alertIdSchema.safeParse('a'.repeat(65)).success)
})

test('only http(s) URLs survive', () => {
  assert.equal(safeExternalUrl('https://www.nps.gov/yose/'), 'https://www.nps.gov/yose/')
  assert.equal(safeExternalUrl('http://nps.gov'), 'http://nps.gov/')
  assert.equal(safeExternalUrl('javascript:alert(1)'), null)
  assert.equal(safeExternalUrl('data:text/html,hi'), null)
  assert.equal(safeExternalUrl('not a url'), null)
  assert.equal(safeExternalUrl(''), null)
  assert.equal(safeExternalUrl(null), null)
})
