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

import { isAuthorizedPoll } from '../lib/cron-auth'

const TOKEN = 'a'.repeat(64)

test('poll auth: CRON_SECRET path never calls the database', async () => {
  let calls = 0
  const check = async () => { calls++; return false }
  assert.equal(await isAuthorizedPoll('Bearer s3cret', check, 's3cret'), true)
  assert.equal(calls, 0)
})

test('poll auth: Vault token accepted only when the database says so', async () => {
  assert.equal(await isAuthorizedPoll(`Bearer ${TOKEN}`, async t => t === TOKEN, 's3cret'), true)
  assert.equal(await isAuthorizedPoll(`Bearer ${TOKEN}`, async () => false, 's3cret'), false)
})

test('poll auth: malformed tokens never reach the database; errors deny', async () => {
  let calls = 0
  const check = async () => { calls++; return true }
  assert.equal(await isAuthorizedPoll('Bearer short', check, 's3cret'), false)
  assert.equal(await isAuthorizedPoll(null, check, 's3cret'), false)
  assert.equal(calls, 0)
  assert.equal(await isAuthorizedPoll(`Bearer ${TOKEN}`, async () => { throw new Error('db down') }, 's3cret'), false)
})
