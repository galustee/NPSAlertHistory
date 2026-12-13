import { z } from 'zod'

/** NPS park codes are four lowercase letters (e.g. "yose"). */
export const parkCodeSchema = z.string().regex(/^[a-z]{4}$/)

/** NPS alert ids are UUID-like; allow letters, digits and hyphens only. */
export const alertIdSchema = z.string().regex(/^[A-Za-z0-9-]{1,64}$/)

const MAX_LIMIT = 100
const MAX_OFFSET = 10_000

/**
 * Parse `limit` and `offset` query parameters. Bad or missing values fall back
 * to the defaults and out-of-range values are clamped, so a request can never
 * ask Postgres for an unbounded page.
 */
export function parsePaging(
  params: URLSearchParams,
  defaults: { limit: number } = { limit: 50 }
): { limit: number; offset: number } {
  const int = (value: string | null, fallback: number) => {
    const parsed = z.coerce.number().int().safeParse(value ?? undefined)
    return parsed.success ? parsed.data : fallback
  }
  const limit = Math.min(Math.max(int(params.get('limit'), defaults.limit), 1), MAX_LIMIT)
  const offset = Math.min(Math.max(int(params.get('offset'), 0), 0), MAX_OFFSET)
  return { limit, offset }
}

/** Only http(s) links from upstream data may be rendered as hrefs. */
export function safeExternalUrl(url: string | null | undefined): string | null {
  if (!url) return null
  try {
    const parsed = new URL(url)
    return parsed.protocol === 'https:' || parsed.protocol === 'http:' ? parsed.toString() : null
  } catch {
    return null
  }
}

/**
 * CDN cache header for public read endpoints. Vercel's edge serves repeats
 * without touching Postgres; polls run every 15 minutes, so a few minutes of
 * staleness is invisible.
 */
export function publicCache(seconds: number): Record<string, string> {
  return { 'Cache-Control': `public, s-maxage=${seconds}, stale-while-revalidate=${seconds * 2}` }
}
