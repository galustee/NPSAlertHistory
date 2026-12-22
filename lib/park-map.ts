import { geoAlbersUsa } from 'd3-geo'

/** Matches public/maps/us-albers.svg (us-atlas states-albers-10m). */
export const MAP_WIDTH = 975
export const MAP_HEIGHT = 610
const projection = geoAlbersUsa().scale(1300).translate([MAP_WIDTH / 2, MAP_HEIGHT / 2])

export type LatLon = { lat: number; lon: number }

/** Albers USA position, or null outside the lower 48, Alaska and Hawaii. */
export function projectPark({ lat, lon }: LatLon): [number, number] | null {
  const p = projection([lon, lat])
  return p ? [Math.round(p[0] * 10) / 10, Math.round(p[1] * 10) / 10] : null
}
