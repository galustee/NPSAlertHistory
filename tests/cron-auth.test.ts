import { test } from 'node:test'
import assert from 'node:assert/strict'
import { isAuthorizedCron } from '../lib/cron-auth'

test('accepts the exact bearer secret', () => {
  assert.equal(isAuthorizedCron('Bearer s3cret', 's3cret'), true)
})

test('rejects wrong, missing or partial values', () => {
  assert.equal(isAuthorizedCron('Bearer wrong', 's3cret'), false)
  assert.equal(isAuthorizedCron('s3cret', 's3cret'), false)
  assert.equal(isAuthorizedCron('Bearer s3cret ', 's3cret'), false)
  assert.equal(isAuthorizedCron(null, 's3cret'), false)
})

test('rejects everything when no secret is configured', () => {
  assert.equal(isAuthorizedCron('Bearer ', ''), false)
  assert.equal(isAuthorizedCron('Bearer undefined', undefined), false)
})
