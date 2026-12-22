import { test } from 'node:test'
import assert from 'node:assert/strict'
import { timelineRows, type TimelineAlert } from '../lib/timeline-rows'

const alert = (title: string, start: string, ongoing = false): TimelineAlert => ({
  id: title + start,
  title,
  category: 'closure',
  start,
  end: start,
  ongoing,
  endKnown: ongoing,
})

test('a notice reposted under the same heading shares a row', () => {
  const rows = timelineRows([
    alert('Hurricane Ridge Road Status 1/3/26 8:00 AM', '2026-01-03'),
    alert('Hurricane Ridge Road Status 2/4/26 8:00 AM', '2026-02-04'),
    alert('Bear activity near campground', '2026-03-01'),
  ])
  assert.deepEqual(rows.map((r) => [r.title, r.alerts.length]), [
    ['Bear activity near campground', 1],
    ['Hurricane Ridge Road Status', 2],
  ])
  assert.equal(rows[1].alerts[0].start, '2026-02-04')
})

test('rows still posted come before newer ones that have come down', () => {
  const rows = timelineRows([alert('Rockfall closure', '2026-05-01'), alert('Bridge out', '2026-01-10', true)])
  assert.deepEqual(rows.map((r) => r.title), ['Bridge out', 'Rockfall closure'])
})
