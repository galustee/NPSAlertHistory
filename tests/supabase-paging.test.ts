import { test } from 'node:test'
import assert from 'node:assert/strict'
import { fetchAllRows } from '../lib/supabase-paging'

test('pages until a short page', async () => {
  const rows = Array.from({ length: 2500 }, (_, i) => i)
  const ranges: Array<[number, number]> = []
  const out = await fetchAllRows<number>(async (from, to) => {
    ranges.push([from, to])
    return { data: rows.slice(from, to + 1), error: null }
  })
  assert.equal(out.length, 2500)
  assert.deepEqual(ranges, [[0, 999], [1000, 1999], [2000, 2999]])
})

test('exact multiple of page size does one extra empty request', async () => {
  const rows = Array.from({ length: 1000 }, (_, i) => i)
  let calls = 0
  const out = await fetchAllRows<number>(async (from, to) => {
    calls++
    return { data: rows.slice(from, to + 1), error: null }
  })
  assert.equal(out.length, 1000)
  assert.equal(calls, 2)
})

test('throws the query error', async () => {
  await assert.rejects(
    fetchAllRows(async () => ({ data: null, error: new Error('boom') })),
    /boom/
  )
})
