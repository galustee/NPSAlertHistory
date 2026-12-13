// Shared helpers and shapes for the public JSON API at /api/v1.
// Shapes are documented in docs/api.md; change them only additively.

import type { AlertRecord, AlertVersion } from '@/lib/alert-history'
import type { ChangeWithPark } from '@/lib/queries'
import { alertPath } from '@/lib/paths'
import { SITE_URL } from '@/lib/site'

export const API_HEADERS = {
  'Cache-Control': 'public, s-maxage=300, stale-while-revalidate=600',
  'Access-Control-Allow-Origin': '*',
}

export function ok(body: unknown): Response {
  return Response.json(body, { headers: API_HEADERS })
}

export function fail(status: number, message: string): Response {
  return Response.json({ error: message }, { status, headers: { ...API_HEADERS, 'Cache-Control': 'no-store' } })
}

/** Run a handler and turn unexpected errors into a 500 without leaking details. */
export async function handle(fn: () => Promise<Response>): Promise<Response> {
  try {
    return await fn()
  } catch (err) {
    console.error('API v1 error:', err)
    return fail(500, 'Internal error')
  }
}

const npsDate = (d: string | null) => (d ? d.slice(0, 10) : null)

export function versionJson(v: AlertVersion, seq: number) {
  return {
    seq,
    title: v.title,
    description: v.description,
    category: v.category,
    url: v.url,
    nps_date: npsDate(v.npsDate),
    first_seen_at: v.seenAt,
  }
}

export function alertJson(parkCode: string, a: AlertRecord, withVersions: boolean) {
  const n = a.versions.length
  return {
    nps_alert_id: a.npsAlertId,
    park_code: parkCode,
    url: SITE_URL + alertPath(parkCode, a.npsAlertId),
    status: a.isActive ? 'posted' : 'removed',
    removed_at: a.removedAt,
    first_seen_at: a.firstSeenAt,
    version_count: n,
    current: versionJson(a.current, n),
    ...(withVersions ? { versions: a.versions.map((v, i) => versionJson(v, n - i)) } : {}),
  }
}

export function changeJson(c: ChangeWithPark) {
  return {
    id: c.row.id,
    kind: c.kind,
    seen_at: c.row.fetched_at,
    park_code: c.park.code,
    park_name: c.park.name,
    nps_alert_id: c.row.nps_alert_id,
    url: SITE_URL + alertPath(c.park.code, c.row.nps_alert_id),
    title: c.row.title,
    description: c.row.description,
    category: c.row.category,
    nps_date: npsDate(c.row.last_updated_by_nps),
  }
}
