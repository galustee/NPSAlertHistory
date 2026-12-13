import { unstable_cache } from 'next/cache'
import { USE_FIXTURES } from '@/lib/alert-rows'
import type { LatLon } from '@/lib/park-map'

const NPS_PARKS_URL = 'https://developer.nps.gov/api/v1/parks?limit=1000'

/** Approximate positions for the sample parks in lib/fixtures.ts. */
const FIXTURE_LOCATIONS: Record<string, LatLon> = {
  acad: { lat: 44.34, lon: -68.27 },
  blri: { lat: 37.0, lon: -80.4 },
  gett: { lat: 39.81, lon: -77.24 },
  grca: { lat: 36.17, lon: -112.68 },
  lavo: { lat: 40.49, lon: -121.41 },
  mora: { lat: 46.86, lon: -121.71 },
  stli: { lat: 40.69, lon: -74.04 },
  yose: { lat: 37.85, lon: -119.56 },
}

/**
 * Park code to latitude and longitude, from the NPS parks API. Cached for a
 * day: the full response is several megabytes, and parks don't move. Failures
 * throw inside the cache so they are not stored.
 */
const fetchLocations = unstable_cache(
  async (): Promise<[string, LatLon][]> => {
    if (USE_FIXTURES) return Object.entries(FIXTURE_LOCATIONS)
    const key = process.env.NPS_API_KEY
    if (!key) throw new Error('NPS_API_KEY is not set')
    const res = await fetch(NPS_PARKS_URL, { cache: 'no-store', headers: { 'X-Api-Key': key } })
    if (!res.ok) throw new Error(`NPS parks API: HTTP ${res.status}`)
    const body = (await res.json()) as { data?: { parkCode?: string; latitude?: string; longitude?: string }[] }
    const out: [string, LatLon][] = []
    for (const p of body.data ?? []) {
      const lat = Number.parseFloat(p.latitude ?? '')
      const lon = Number.parseFloat(p.longitude ?? '')
      if (p.parkCode && Number.isFinite(lat) && Number.isFinite(lon)) out.push([p.parkCode.toLowerCase(), { lat, lon }])
    }
    if (out.length === 0) throw new Error('NPS parks API returned no coordinates')
    return out
  },
  ['park-locations'],
  { revalidate: 86_400 }
)

/** Empty when the locations can't be loaded; the page then leaves the map out. */
export async function getParkLocations(): Promise<Map<string, LatLon>> {
  try {
    return new Map(await fetchLocations())
  } catch (err) {
    console.error('park locations unavailable:', err instanceof Error ? err.message : err)
    return new Map()
  }
}
