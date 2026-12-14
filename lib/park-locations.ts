import { unstable_cache } from 'next/cache'
import { USE_FIXTURES } from '@/lib/alert-rows'
import type { LatLon } from '@/lib/park-map'

const NPS_PARKS_URL = 'https://developer.nps.gov/api/v1/parks?limit=1000'

export interface ParkGeo extends LatLon {
  /** Comma-separated USPS state/territory codes from NPS (e.g. "CA", "NC,VA"). */
  states: string
}

/**
 * Normalize a park code: lowercase and strip stray NPS locale prefixes like
 * "es-es/cham" so routes and lookups never 404 or split one park in two.
 */
export function canonicalParkCode(raw: string): string {
  return raw.trim().toLowerCase().replace(/^[a-z]{2}-[a-z]{2}\//, '')
}

/** Alert-feed park codes that alias a different official NPS parks API code. */
const CODE_ALIASES: Record<string, string> = {
  inau: 'thri',
}

/** Administrative NPS codes that are system-wide rather than a single geographic park. */
export const NON_GEOGRAPHIC_PARK_CODES = new Set(['opot'])

/** Contiguous-US units occasionally missing or aliased in the NPS /parks coordinate list. */
const FALLBACK_GEO: Record<string, ParkGeo> = {
  cham: { lat: 31.7667, lon: -106.4536, states: 'TX' },
  thri: { lat: 42.9016, lon: -78.8725, states: 'NY' },
  inau: { lat: 42.9016, lon: -78.8725, states: 'NY' },
}

/** Approximate positions and states for the sample parks in lib/fixtures.ts. */
const FIXTURE_GEO: Record<string, ParkGeo> = {
  acad: { lat: 44.34, lon: -68.27, states: 'ME' },
  blri: { lat: 37.0, lon: -80.4, states: 'NC,VA' },
  gett: { lat: 39.81, lon: -77.24, states: 'PA' },
  grca: { lat: 36.17, lon: -112.68, states: 'AZ' },
  lavo: { lat: 40.49, lon: -121.41, states: 'CA' },
  mora: { lat: 46.86, lon: -121.71, states: 'WA' },
  stli: { lat: 40.69, lon: -74.04, states: 'NY,NJ' },
  yose: { lat: 37.85, lon: -119.56, states: 'CA' },
}

/**
 * Park code to latitude, longitude and states, from the NPS parks API. Cached
 * for a day: the full response is several megabytes, and parks don't move.
 * Failures throw inside the cache so they are not stored.
 */
const fetchParkGeo = unstable_cache(
  async (): Promise<[string, ParkGeo][]> => {
    if (USE_FIXTURES) return Object.entries(FIXTURE_GEO)
    const key = process.env.NPS_API_KEY
    if (!key) throw new Error('NPS_API_KEY is not set')
    const res = await fetch(NPS_PARKS_URL, { cache: 'no-store', headers: { 'X-Api-Key': key } })
    if (!res.ok) throw new Error(`NPS parks API: HTTP ${res.status}`)
    const body = (await res.json()) as {
      data?: { parkCode?: string; latitude?: string; longitude?: string; states?: string }[]
    }
    const map = new Map<string, ParkGeo>()
    for (const p of body.data ?? []) {
      const code = p.parkCode ? canonicalParkCode(p.parkCode) : ''
      const lat = Number.parseFloat(p.latitude ?? '')
      const lon = Number.parseFloat(p.longitude ?? '')
      if (code && Number.isFinite(lat) && Number.isFinite(lon)) {
        map.set(code, { lat, lon, states: (p.states ?? '').trim() })
      }
    }
    for (const [alias, target] of Object.entries(CODE_ALIASES)) {
      const found = map.get(target)
      if (found && !map.has(alias)) map.set(alias, found)
    }
    for (const [code, geo] of Object.entries(FALLBACK_GEO)) {
      if (!map.has(code)) map.set(code, geo)
    }
    if (map.size === 0) throw new Error('NPS parks API returned no coordinates')
    return [...map.entries()]
  },
  ['park-geo'],
  { revalidate: 86_400 }
)

/** Empty when the NPS parks metadata can't be loaded. */
export async function getParkGeo(): Promise<Map<string, ParkGeo>> {
  try {
    return new Map(await fetchParkGeo())
  } catch (err) {
    console.error('park locations unavailable:', err instanceof Error ? err.message : err)
    return new Map()
  }
}

/** Empty when the locations can't be loaded; the page then leaves the map out. */
export async function getParkLocations(): Promise<Map<string, LatLon>> {
  return getParkGeo()
}
