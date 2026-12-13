import { test } from 'node:test'
import assert from 'node:assert/strict'
import { diffSnapshot, type KnownAlert } from '../lib/diff-snapshot'
import { contentHash, normalizeText, npsDate } from '../lib/alert-hash'
import type { NPSAlert } from '../lib/nps'

const a = (id: string, title = `title ${id}`, park = 'yose', date = '2026-12-13 00:00:00.0'): NPSAlert => ({
  id, parkCode: park, title, description: 'd', category: 'Caution', url: '', lastIndexedDate: date,
})
const known = (id: string, over: Partial<KnownAlert> = {}, title = `title ${id}`): KnownAlert => ({
  alert_id: `uuid-${id}`, park_code: 'yose', nps_alert_id: id, is_current: true, missed_at: null,
  content_hash: contentHash(a(id, title)), ...over,
})
const opts = { previousFeedSize: null }

test('hash ignores the NPS date and cosmetic whitespace', () => {
  assert.equal(contentHash(a('1', 'x', 'yose', '2026-01-01')), contentHash(a('1', 'x', 'yose', '2026-02-02')))
  assert.equal(contentHash({ ...a('1'), description: 'a  b\r\nc ' }), contentHash({ ...a('1'), description: 'a b\nc' }))
  assert.notEqual(contentHash(a('1', 'x')), contentHash(a('1', 'y')))
  assert.equal(normalizeText(null), '')
  assert.equal(npsDate('2026-03-04 00:00:00.0'), '2026-03-04')
  assert.equal(npsDate(''), null)
})

test('new id appears', () => {
  const d = diffSnapshot([], [a('1')], opts)
  assert.equal(d.appeared.length, 1)
  assert.equal(d.appeared[0].nps_alert_id, '1')
  assert.equal(d.appeared[0].version.nps_date, '2026-12-13')
})

test('unchanged id is only seen, even with a new NPS date', () => {
  const d = diffSnapshot([known('1')], [a('1', 'title 1', 'yose', '2026-12-14')], opts)
  assert.deepEqual(d.seen, [{ alert_id: 'uuid-1', nps_date: '2026-12-14' }])
  assert.equal(d.edited.length + d.appeared.length, 0)
})

test('changed wording is an edit', () => {
  const d = diffSnapshot([known('1')], [a('1', 'new title')], opts)
  assert.equal(d.edited.length, 1)
  assert.equal(d.edited[0].version.title, 'new title')
})

test('first absence is a miss, second is a removal', () => {
  const first = diffSnapshot([known('1'), known('2')], [a('2')], opts)
  assert.deepEqual(first.missed, ['uuid-1'])
  assert.deepEqual(first.removed, [])
  const second = diffSnapshot([known('1', { missed_at: '2026-12-13T00:00:00Z' }), known('2')], [a('2')], opts)
  assert.deepEqual(second.removed, ['uuid-1'])
  assert.deepEqual(second.missed, [])
})

test('removed alert that returns reappears, with a version only if wording changed', () => {
  const same = diffSnapshot([known('1', { is_current: false })], [a('1')], opts)
  assert.deepEqual(same.reappeared, [{ alert_id: 'uuid-1', version: null }])
  const changed = diffSnapshot([known('1', { is_current: false })], [a('1', 'other')], opts)
  assert.equal(changed.reappeared[0].version?.title, 'other')
})

test('already removed alerts that stay absent produce nothing', () => {
  const d = diffSnapshot([known('1', { is_current: false })], [a('2')], opts)
  assert.deepEqual(d.removed, [])
  assert.deepEqual(d.missed, [])
})

test('short feed skips all removals but still records sightings', () => {
  const ks = Array.from({ length: 10 }, (_, i) => known(String(i)))
  const d = diffSnapshot(ks, [a('0'), a('1')], { previousFeedSize: 10 })
  assert.equal(d.removals_skipped, true)
  assert.deepEqual(d.missed, [])
  assert.equal(d.seen.length, 2)
})

test('feed at exactly 80% is trusted', () => {
  const ks = Array.from({ length: 10 }, (_, i) => known(String(i)))
  const feed = Array.from({ length: 8 }, (_, i) => a(String(i)))
  const d = diffSnapshot(ks, feed, { previousFeedSize: 10 })
  assert.equal(d.removals_skipped, false)
  assert.equal(d.missed.length, 2)
})

test('same id in two parks is two alerts; duplicates in one park are counted once', () => {
  const d = diffSnapshot([], [a('1', 't', 'yose'), a('1', 't', 'grca'), a('1', 't', 'yose')], opts)
  assert.equal(d.appeared.length, 2)
  assert.equal(d.duplicates, 1)
})
