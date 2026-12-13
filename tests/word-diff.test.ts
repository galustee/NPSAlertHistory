import { test } from 'node:test'
import assert from 'node:assert/strict'
import { diffStats, wordDiff } from '../lib/word-diff'

test('wordDiff marks changed words and keeps the rest', () => {
  const segs = wordDiff('The gate closes at 4 p.m.', 'The gate closes at 3:30 p.m. Check first.')
  const added = segs.filter((s) => s.kind === 'added').map((s) => s.text.trim())
  const removed = segs.filter((s) => s.kind === 'removed').map((s) => s.text.trim())
  assert.deepEqual(removed, ['4'])
  assert.ok(added.includes('3:30'))
  // Reassembling the unchanged and added parts gives the new text.
  assert.equal(segs.filter((s) => s.kind !== 'removed').map((s) => s.text).join(''), 'The gate closes at 3:30 p.m. Check first.')
})

test('diffStats counts words', () => {
  assert.deepEqual(diffStats(wordDiff('a b c', 'a x c d')), { added: 2, removed: 1 })
})

test('identical text has no changes', () => {
  assert.deepEqual(diffStats(wordDiff('same words', 'same words')), { added: 0, removed: 0 })
})
