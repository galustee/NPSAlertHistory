/** Path of an alert's permanent page. NPS alert ids are stable across data eras. */
export function alertPath(parkCode: string, npsAlertId: string): string {
  return `/parks/${parkCode}/alerts/${encodeURIComponent(npsAlertId)}`
}

export function parkPath(parkCode: string): string {
  return `/parks/${parkCode}`
}
