/**
 * D2: load every NPS unit from the /parks endpoint into `parks`, with states,
 * coordinates and a designation group. Needs the era 2 migration (new columns).
 *
 *   SUPABASE_URL=... SUPABASE_SERVICE_KEY=... NPS_API_KEY=... npx tsx scripts/seed-parks.ts [--commit]
 *
 * Without --commit it prints what would change. Existing park ids are kept
 * (upsert on park_code), so alert foreign keys are unaffected.
 * `timezone` is left for later: the NPS API does not return one.
 */
import { createClient } from '@supabase/supabase-js'
import { designationGroup } from '../lib/designation'

interface NpsPark {
  parkCode: string
  fullName: string
  designation: string
  states: string
  latitude: string
  longitude: string
}

async function fetchAllParks(apiKey: string): Promise<NpsPark[]> {
  const out: NpsPark[] = []
  for (let start = 0, total = Infinity; start < total; start += 500) {
    const res = await fetch(`https://developer.nps.gov/api/v1/parks?limit=500&start=${start}&api_key=${encodeURIComponent(apiKey)}`)
    if (!res.ok) throw new Error(`NPS /parks HTTP ${res.status}`)
    const body = (await res.json()) as { data: NpsPark[]; total: string }
    total = Number(body.total)
    if (!body.data.length) break
    out.push(...body.data)
  }
  return out
}

const num = (s: string) => (s && Number.isFinite(Number(s)) ? Number(s) : null)

async function main() {
  const { SUPABASE_URL, SUPABASE_SERVICE_KEY, NPS_API_KEY } = process.env
  if (!SUPABASE_URL || !SUPABASE_SERVICE_KEY || !NPS_API_KEY) throw new Error('Set SUPABASE_URL, SUPABASE_SERVICE_KEY, NPS_API_KEY')
  const db = createClient(SUPABASE_URL, SUPABASE_SERVICE_KEY)

  const parks = await fetchAllParks(NPS_API_KEY)
  const rows = parks.map(p => ({
    park_code: p.parkCode,
    name: p.fullName,
    designation: p.designation || null,
    designation_group: designationGroup(p.designation),
    states: p.states || null,
    latitude: num(p.latitude),
    longitude: num(p.longitude),
    updated_at: new Date().toISOString(),
  }))

  const { data: existing, error } = await db.from('parks').select('park_code')
  if (error) throw error
  const have = new Set((existing ?? []).map(p => p.park_code))
  const added = rows.filter(r => !have.has(r.park_code))
  const missingFromNps = [...have].filter(c => !rows.some(r => r.park_code === c))
  console.log(`NPS units: ${rows.length}; in database: ${have.size}; new: ${added.length}`)
  if (missingFromNps.length) console.log(`In database but not in NPS /parks (left as is): ${missingFromNps.join(', ')}`)

  if (!process.argv.includes('--commit')) {
    console.log('Dry run. Pass --commit to write.')
    return
  }
  for (let i = 0; i < rows.length; i += 200) {
    const { error: upErr } = await db.from('parks').upsert(rows.slice(i, i + 200), { onConflict: 'park_code' })
    if (upErr) throw upErr
  }
  console.log('Parks upserted.')
}

main().catch(err => { console.error(err); process.exit(1) })
