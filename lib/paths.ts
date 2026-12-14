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

/** Path of an alert's permanent page. NPS alert ids are stable across data eras. */
export function alertPath(parkCode: string, npsAlertId: string): string {
  return `/parks/${canonicalParkCode(parkCode)}/alerts/${encodeURIComponent(npsAlertId)}`
}

export function parkPath(parkCode: string): string {
  return `/parks/${canonicalParkCode(parkCode)}`
}
