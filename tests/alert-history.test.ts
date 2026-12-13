import { test } from 'node:test'
import assert from 'node:assert/strict'
import { activeAlertsByPark, classifyChanges, groupAlerts } from '../lib/alert-history'
import type { AlertRow } from '../lib/alert-rows'

function row(id: string, alert: string, fetched: string, description: string, active = true): AlertRow {
  return {
    id,
    park_id: 'p1',
    nps_alert_id: alert,
    title: 'Road closed',
    description,
    category: 'Park Closure',
    url: null,
    last_updated_by_nps: fetched.slice(0, 10) + 'T00:00:00',
    fetched_at: fetched,
    is_active: active,
  }
}

const rows = [
  row('1', 'a', '2026-01-01T10:00:00Z', 'v1'),
  row('2', 'a', '2026-01-02T10:00:00Z', 'v1'), // re-indexed, identical
  row('3', 'a', '2026-01-03T10:00:00Z', 'v2'),
  row('4', 'b', '2026-01-02T12:00:00Z', 'only', true),
  row('5', 'b', '2026-01-04T12:00:00Z', 'only', false),
]

test('groupAlerts drops identical re-indexed copies and orders newest first', () => {
  const a = groupAlerts(rows).find((r) => r.npsAlertId === 'a')!
  assert.deepEqual(a.versions.map((v) => v.description), ['v2', 'v1'])
  assert.equal(a.current.id, '3')
  assert.equal(a.firstSeenAt, '2026-01-01T10:00:00Z')
  assert.equal(a.isActive, true)
})

test('the newest row decides whether an alert is active', () => {
  const b = groupAlerts(rows).find((r) => r.npsAlertId === 'b')!
  assert.equal(b.isActive, false)
  assert.equal(activeAlertsByPark(rows).get('p1')!.active, 1)
})

test('classifyChanges labels posts and edits and skips identical rows', () => {
  const recent = [...rows].reverse()
  const kinds = classifyChanges(recent, rows).map((c) => `${c.row.id}:${c.kind}`)
  assert.deepEqual(kinds, ['4:posted', '3:edited', '1:posted'])
})
