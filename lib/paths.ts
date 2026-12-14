import { canonicalParkCode } from '@/lib/park-locations'

/** Path of an alert's permanent page. NPS alert ids are stable across data eras. */
export function alertPath(parkCode: string, npsAlertId: string): string {
  return `/parks/${canonicalParkCode(parkCode)}/alerts/${encodeURIComponent(npsAlertId)}`
}

export function parkPath(parkCode: string): string {
  return `/parks/${canonicalParkCode(parkCode)}`
}
