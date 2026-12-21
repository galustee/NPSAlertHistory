/**
 * Normalize a park code: lowercase and strip stray NPS locale prefixes like
 * "es-es/cham" so routes and lookups never 404 or split one park in two.
 * Kept pure and free of server imports so client components can import paths safely.
 */
export function canonicalParkCode(raw: string | null | undefined): string {
  return (raw ?? '').trim().toLowerCase().replace(/^[a-z]{2}-[a-z]{2}\//, '')
}

/** Administrative NPS codes that are system-wide rather than a single geographic park. */
export const NON_GEOGRAPHIC_PARK_CODES = new Set(['opot'])

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const SHORT_HEX_ID_RE = /^[0-9a-f]{8}$/i
const SHORT_HEX_SUFFIX_RE = /(?:^|-)([0-9a-f]{8})$/i

/** Shorten standard NPS UUIDs to their 8-char hex prefix; keep non-UUID IDs verbatim. */
export function compactAlertId(npsAlertId: string): string {
  const id = npsAlertId.trim()
  return UUID_RE.test(id) ? id.slice(0, 8).toLowerCase() : id
}

/** Turn an alert title into a short, readable lowercase URL slug. */
export function slugifyAlertTitle(title: string | null | undefined, maxLen = 48): string {
  if (!title) return ''
  const cleaned = title
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/['’`]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
  if (cleaned.length <= maxLen) return cleaned
  const cut = cleaned.slice(0, maxLen)
  const lastDash = cut.lastIndexOf('-')
  return (lastDash >= 16 ? cut.slice(0, lastDash) : cut).replace(/-+$/, '')
}

/**
 * Compact URL segment for an alert.
 * For standard NPS UUIDs (or pre-compacted 8-char hex prefixes), produces
 * `<title-slug>-<8-char-hex-prefix>`, e.g. `tioga-road-closed-66925b3a` (or
 * `66925b3a` when no title is provided). Non-UUID IDs keep their raw id.
 */
export function alertSlug(npsAlertId: string, title?: string | null): string {
  const id = npsAlertId.trim()
  if (!UUID_RE.test(id) && !SHORT_HEX_ID_RE.test(id)) return id
  const shortId = id.slice(0, 8).toLowerCase()
  const slug = slugifyAlertTitle(title)
  return slug ? `${slug}-${shortId}` : shortId
}

/**
 * Parse the `[id]` segment of `/parks/[code]/alerts/[id]`.
 * Accepts canonical `<slug>-<8hex>`, bare `<8hex>`, legacy full UUIDs, and non-UUID fixture IDs.
 */
export function parseAlertParam(raw: string): { kind: 'exact'; id: string } | { kind: 'prefix'; prefix: string } {
  const trimmed = raw.trim()
  if (UUID_RE.test(trimmed)) return { kind: 'exact', id: trimmed }
  const match = trimmed.match(SHORT_HEX_SUFFIX_RE)
  if (match) return { kind: 'prefix', prefix: match[1].toLowerCase() }
  return { kind: 'exact', id: trimmed }
}

/** Path of an alert's permanent page. */
export function alertPath(parkCode: string, npsAlertId: string, title?: string | null): string {
  return `/parks/${canonicalParkCode(parkCode)}/alerts/${encodeURIComponent(alertSlug(npsAlertId, title))}`
}

export function parkPath(parkCode: string): string {
  return `/parks/${canonicalParkCode(parkCode)}`
}
