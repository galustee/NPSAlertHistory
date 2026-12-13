import { test } from 'node:test'
import assert from 'node:assert/strict'
import { diffExcerpt, diffStats, wordDiff } from '../lib/word-diff'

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

test('dates and a.m. stay whole', () => {
  const segs = wordDiff('Opens 10/26/2026 at 10 a.m. today.', 'Opens 10/28/2026 at 10 a.m. today.')
  assert.deepEqual(segs.filter((s) => s.kind !== 'same').map((s) => [s.kind, s.text]), [
    ['removed', '10/26/2026'],
    ['added', '10/28/2026'],
  ])
})

test('a rewritten sentence is replaced whole, and joins give back both texts', () => {
  const before = 'The gate is closed today for public safety. Chains required.'
  const after = 'Road open to Paradise until 4 p.m. with no delays expected. Chains required.'
  const segs = wordDiff(before, after)
  assert.equal(segs.filter((s) => s.kind !== 'added').map((s) => s.text).join(''), before)
  assert.equal(segs.filter((s) => s.kind !== 'removed').map((s) => s.text).join(''), after)
  assert.equal(segs[0].kind, 'removed')
  assert.equal(segs[0].text, 'The gate is closed today for public safety. ')
})

test('diffExcerpt trims unchanged context', () => {
  const before = 'one two three four five six seven eight nine ten eleven twelve. The gate opens at 10 a.m. today and stays open.'
  const after = 'one two three four five six seven eight nine ten eleven twelve. The gate opens at 11 a.m. today and stays open.'
  const ex = diffExcerpt(wordDiff(before, after), 3)
  assert.equal(ex[0].text, '…gate opens at ')
  assert.deepEqual(ex.filter((s) => s.kind !== 'same').map((s) => s.text), ['10', '11'])
})
