import { test } from 'node:test'
import assert from 'node:assert/strict'
import { fetchAllNpsAlerts, type NPSAlert } from '../lib/nps'

function alert(i: number): NPSAlert {
  return {
    id: `id-${i}`, parkCode: 'yose', title: `t${i}`, description: '', category: 'Information',
    url: '', lastIndexedDate: '2026-12-13 00:00:00.0',
  }
}

function fakeFeed(total: number, opts: { failAt?: number; reportTotal?: number; dropFrom?: number } = {}) {
  const all = Array.from({ length: total }, (_, i) => alert(i))
  const calls: string[] = []
  const fn = async (url: string) => {
    calls.push(url)
    const u = new URL(url)
    const start = Number(u.searchParams.get('start'))
    const limit = Number(u.searchParams.get('limit'))
    if (opts.failAt === start) return new Response('nope', { status: 503 })
    let data = all.slice(start, start + limit)
    if (opts.dropFrom !== undefined && start >= opts.dropFrom) data = []
    return Response.json({ data, total: String(opts.reportTotal ?? total), start: String(start), limit: String(limit) })
  }
  return { fn, calls }
}

test('fetches every page until total', async () => {
  const { fn, calls } = fakeFeed(1234)
  const r = await fetchAllNpsAlerts('k', fn)
  assert.equal(r.alerts.length, 1234)
  assert.equal(r.total, 1234)
  assert.equal(calls.length, 3)
})

test('single page', async () => {
  const { fn, calls } = fakeFeed(12)
  const r = await fetchAllNpsAlerts('k', fn)
  assert.equal(r.alerts.length, 12)
  assert.equal(calls.length, 1)
})

test('throws on HTTP error on a later page', async () => {
  const { fn } = fakeFeed(1234, { failAt: 500 })
  await assert.rejects(fetchAllNpsAlerts('k', fn), /HTTP 503/)
})

test('throws when fewer rows arrive than total', async () => {
  const { fn } = fakeFeed(1234, { dropFrom: 1000 })
  await assert.rejects(fetchAllNpsAlerts('k', fn), /incomplete/)
})

test('throws on an empty feed', async () => {
  const { fn } = fakeFeed(0)
  await assert.rejects(fetchAllNpsAlerts('k', fn), /empty/)
})

test('throws on invalid JSON', async () => {
  const fn = async () => new Response('<html>', { status: 200 })
  await assert.rejects(fetchAllNpsAlerts('k', fn), /invalid JSON/)
})

test('throws when total is missing', async () => {
  const fn = async () => Response.json({ data: [alert(1)] })
  await assert.rejects(fetchAllNpsAlerts('k', fn), /valid total/)
})

test('sends the API key in a header, never in the URL', async () => {
  const seen: { url: string; key: string | null }[] = []
  const fn = async (url: string, init?: RequestInit) => {
    seen.push({ url, key: new Headers(init?.headers).get('x-api-key') })
    return Response.json({ data: [alert(0)], total: '1' })
  }
  await fetchAllNpsAlerts('secret-key', fn)
  assert.equal(seen.length, 1)
  assert.equal(seen[0].key, 'secret-key')
  assert.ok(!seen[0].url.includes('secret-key'))
  assert.ok(!seen[0].url.includes('api_key'))
})
