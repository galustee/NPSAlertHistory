import { test } from 'node:test'
import assert from 'node:assert/strict'
import { snippet } from '../lib/snippet'

test('marks every case-insensitive match in the window', () => {
  const parts = snippet('Rockfall closed the trail. More rockfall is likely.', 'rockfall')!
  assert.deepEqual(parts.filter((p) => p.match).map((p) => p.text), ['Rockfall', 'rockfall'])
  assert.equal(parts.map((p) => p.text).join(''), 'Rockfall closed the trail. More rockfall is likely.')
})

test('trims long text around the first match', () => {
  const long = 'word '.repeat(100) + 'bear activity ' + 'word '.repeat(100)
  const parts = snippet(long, 'Bear Activity', 20)!
  const joined = parts.map((p) => p.text).join('')
  assert.ok(joined.startsWith('… '))
  assert.ok(joined.endsWith(' …'))
  assert.ok(joined.length < 80)
})

test('returns null without a match', () => {
  assert.equal(snippet('nothing here', 'snow'), null)
})

test('a short phrase has to start a word', () => {
  assert.equal(snippet('The visitor center office is closed for service.', 'ice'), null)
  const parts = snippet('Office closed: ice on the road.', 'ice')!
  assert.deepEqual(parts.filter((p) => p.match).map((p) => p.text), ['ice'])
})

test('punctuation in a phrase is taken literally', () => {
  assert.equal(snippet('Road (upper) closed', '(upper)')!.find((p) => p.match)!.text, '(upper)')
})
