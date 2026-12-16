import { test } from 'node:test'
import assert from 'node:assert/strict'
import { filtersToQuery, parseChangeFilters } from '../lib/filters'

test('parses and normalises valid filters', () => {
  const f = parseChangeFilters({ category: 'Park Closure', park: 'MORA', kind: 'edited', from: '2026-12-01', type: 'National Park' })
  assert.deepEqual(f, { category: 'closure', park: 'mora', kind: 'edited', from: '2026-12-01', type: 'National Park' })
})

test('drops invalid values', () => {
  const f = parseChangeFilters(new URLSearchParams('category=weather&park=../x&kind=deleted&from=yesterday&before=nope'))
  assert.deepEqual(f, {})
})

test('round-trips through the query string', () => {
  const f = parseChangeFilters({ category: 'danger', to: '2026-12-31', q: 'road closed' })
  assert.deepEqual(parseChangeFilters(new URLSearchParams(filtersToQuery(f).slice(1))), f)
})

test('normalises keyword filter q and drops blank values', () => {
  assert.deepEqual(parseChangeFilters({ q: '  bear   activity  ' }), { q: 'bear activity' })
  assert.deepEqual(parseChangeFilters({ q: '   ' }), {})
})
