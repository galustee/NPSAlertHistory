/**
 * Writes public/maps/us-albers.svg: the US land outline and state borders in
 * the Albers USA layout used by the park map (viewBox 975 x 610, the same
 * projection as `projectPark` in lib/park-map.ts). Run after upgrading us-atlas:
 *   npx tsx scripts/build-us-map.ts
 */
import { mkdirSync, writeFileSync } from 'node:fs'
import { geoPath } from 'd3-geo'
import { feature, mesh } from 'topojson-client'
import type { GeometryCollection, Topology } from 'topojson-specification'
import us from 'us-atlas/states-albers-10m.json' with { type: 'json' }

const topo = us as unknown as Topology<{ states: GeometryCollection; nation: GeometryCollection }>
const path = geoPath().digits(0)
const nation = path(feature(topo, topo.objects.nation))
const borders = path(mesh(topo, topo.objects.states, (a, b) => a !== b))

const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 975 610">
<style>.n{fill:#ebebeb;stroke:#cfcfcf;stroke-width:1}.s{fill:none;stroke:#fafafa;stroke-width:1}@media (prefers-color-scheme:dark){.n{fill:#2a2925;stroke:#45423b}.s{stroke:#1a1916}}</style>
<path class="n" d="${nation}"/>
<path class="s" d="${borders}"/>
</svg>
`
mkdirSync('public/maps', { recursive: true })
writeFileSync('public/maps/us-albers.svg', svg)
console.log(`public/maps/us-albers.svg: ${svg.length} bytes`)
