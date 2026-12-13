export interface NPSAlert {
  parkCode: string
  title: string
  description: string
  category: string
  url: string
  lastIndexedDate: string
  id: string
}

interface NPSResponse {
  data: NPSAlert[]
  total?: string
  limit?: string
  start?: string
}

const NPS_ALERTS_URL = 'https://developer.nps.gov/api/v1/alerts'
const PAGE_SIZE = 500
// Hard stop so a bad `total` can never loop forever (500 * 40 = 20,000 alerts).
const MAX_PAGES = 40

type FetchFn = (url: string, init?: RequestInit) => Promise<Response>

/**
 * Fetch every page of the NPS alerts feed and check it is complete.
 *
 * Throws (so the caller changes nothing) when any page fails, the body is not
 * the expected shape, or the number of alerts received differs from the
 * `total` NPS reports. A partial feed must never be treated as the full set,
 * because the poller marks missing alerts inactive.
 */
export async function fetchAllNpsAlerts(
  apiKey: string,
  fetchFn: FetchFn = fetch
): Promise<{ alerts: NPSAlert[]; total: number; pages: number }> {
  const alerts: NPSAlert[] = []
  let total = -1
  let start = 0
  let pages = 0

  while (total < 0 || start < total) {
    if (pages >= MAX_PAGES) {
      throw new Error(`NPS feed exceeded ${MAX_PAGES} pages (total=${total})`)
    }
    // The key goes in a header, not the query string, so it never lands in URL logs.
    const url = `${NPS_ALERTS_URL}?limit=${PAGE_SIZE}&start=${start}`
    const res = await fetchFn(url, { cache: 'no-store', headers: { 'X-Api-Key': apiKey } })
    if (!res.ok) {
      throw new Error(`NPS API error: HTTP ${res.status} at start=${start}`)
    }

    let body: NPSResponse
    try {
      body = (await res.json()) as NPSResponse
    } catch {
      throw new Error(`NPS API returned invalid JSON at start=${start}`)
    }
    if (!body || !Array.isArray(body.data)) {
      throw new Error(`NPS API response has no data array at start=${start}`)
    }

    const pageTotal = Number.parseInt(body.total ?? '', 10)
    if (!Number.isFinite(pageTotal) || pageTotal < 0) {
      throw new Error(`NPS API response has no valid total at start=${start}`)
    }
    if (total >= 0 && pageTotal !== total) {
      throw new Error(`NPS total changed between pages (${total} -> ${pageTotal})`)
    }
    total = pageTotal

    alerts.push(...body.data)
    pages++
    if (body.data.length === 0) break
    start += PAGE_SIZE
  }

  if (alerts.length !== total) {
    throw new Error(`NPS feed incomplete: received ${alerts.length} of ${total} alerts`)
  }
  if (total === 0) {
    throw new Error('NPS feed is empty; refusing to treat that as "no alerts anywhere"')
  }

  return { alerts, total, pages }
}
