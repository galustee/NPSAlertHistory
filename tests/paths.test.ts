import { test } from 'node:test'
import assert from 'node:assert/strict'
import { alertPath, alertSlug, canonicalParkCode, compactAlertId, parseAlertParam, slugifyAlertTitle } from '../lib/paths'
import { alertIdSchema } from '../lib/validation'

const UUID = '66925B3A-390A-40B0-AEBE-D4EB6D5A0528'

test('canonicalParkCode strips NPS locale prefixes and lowercases', () => {
  assert.equal(canonicalParkCode('YOSE'), 'yose')
  assert.equal(canonicalParkCode('es-es/cham'), 'cham')
})

test('slugifyAlertTitle normalizes punctuation, diacritics, and truncates on word boundaries', () => {
  assert.equal(slugifyAlertTitle('Tioga Road closed'), 'tioga-road-closed')
  assert.equal(slugifyAlertTitle("Culp’s Hill: Café & Trail's End!"), 'culps-hill-cafe-trails-end')
  const long = slugifyAlertTitle('Water pipeline break: limited water on corridor trails near Havasupai Gardens')
  assert.ok(long.length <= 48, long)
  assert.equal(long, 'water-pipeline-break-limited-water-on-corridor')
})

test('compactAlertId trims standard UUIDs and preserves non-UUID IDs', () => {
  assert.equal(compactAlertId(UUID), '66925b3a')
  assert.equal(compactAlertId('a-paradise'), 'a-paradise')
})

test('alertSlug pairs readable title slug with lowercase 8-char UUID prefix', () => {
  const slug = alertSlug(UUID, 'Tioga Road closed')
  assert.equal(slug, 'tioga-road-closed-66925b3a')
  assert.ok(alertIdSchema.safeParse(slug).success)
  assert.equal(alertSlug('66925b3a', 'Tioga Road closed'), 'tioga-road-closed-66925b3a')
  assert.equal(alertSlug(UUID), '66925b3a')
  assert.equal(alertSlug(UUID, '!!!'), '66925b3a')
  assert.equal(alertSlug('a-tioga', 'Tioga Road closed'), 'a-tioga')
})

test('alertPath builds readable park alert URLs', () => {
  assert.equal(alertPath('YOSE', UUID, 'Tioga Road closed'), '/parks/yose/alerts/tioga-road-closed-66925b3a')
  assert.equal(alertPath('YOSE', '66925b3a', 'Tioga Road closed'), '/parks/yose/alerts/tioga-road-closed-66925b3a')
  assert.equal(alertPath('es-es/cham', UUID, 'Visitor Center Hours'), '/parks/cham/alerts/visitor-center-hours-66925b3a')
})

test('parseAlertParam resolves readable slugs, short prefixes, legacy UUIDs, and non-UUIDs', () => {
  assert.deepEqual(parseAlertParam('tioga-road-closed-66925b3a'), { kind: 'prefix', prefix: '66925b3a' })
  assert.deepEqual(parseAlertParam('66925b3a'), { kind: 'prefix', prefix: '66925b3a' })
  assert.deepEqual(parseAlertParam(UUID), { kind: 'exact', id: UUID })
  assert.deepEqual(parseAlertParam(UUID.toLowerCase()), { kind: 'exact', id: UUID.toLowerCase() })
  assert.deepEqual(parseAlertParam('a-tioga'), { kind: 'exact', id: 'a-tioga' })
})
