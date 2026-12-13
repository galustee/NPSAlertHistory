import { supabase } from '@/lib/supabase'
import parkNameMapping from '@/park-names-mapping.json'
import parkDesignationMapping from '@/park-designations-mapping.json'
import { fetchAllNpsAlerts } from '@/lib/nps'
import { fetchAllRows } from '@/lib/supabase-paging'
import { ERA2 } from '@/lib/data-model'
import { runPoll } from '@/lib/poller'
import { supabasePollStore } from '@/lib/poll-store-supabase'
import { isAuthorizedPoll, pingHealthcheck } from '@/lib/cron-auth'

// Skip deactivation when the feed is much smaller than the set we believe is
// live. A sudden drop is far more likely to be an NPS outage than a mass removal.
const MIN_FEED_RATIO = 0.8

// Cache for park names to avoid repeated lookups
const parkNameCache: Map<string, string> = new Map()
const parkDesignationCache: Map<string, string> = new Map()

function getParkFullName(parkCode: string): string {
  // Check cache first
  if (parkNameCache.has(parkCode)) {
    return parkNameCache.get(parkCode)!
  }

  // Look up in the static mapping (generated once from NPS API)
  const mapping = parkNameMapping as Record<string, string>
  const fullName = mapping[parkCode] || parkCode

  // Cache the result
  parkNameCache.set(parkCode, fullName)

  return fullName
}

function getParkDesignation(parkCode: string): string | null {
  // Check cache first
  if (parkDesignationCache.has(parkCode)) {
    return parkDesignationCache.get(parkCode)!
  }

  // Look up in the static mapping
  const mapping = parkDesignationMapping as Record<string, string>
  const designation = mapping[parkCode] || null

  // Cache the result
  if (designation) {
    parkDesignationCache.set(parkCode, designation)
  }

  return designation
}

// GET stays for the existing schedulers (pg_cron, GitHub Actions); POST is preferred.
export async function GET(req: Request) {
  return handlePoll(req)
}

export async function POST(req: Request) {
  return handlePoll(req)
}

async function handlePoll(req: Request) {
  // Verify this is a request from one of our schedulers
  const checkDbToken = async (token: string) => {
    const { data, error } = await supabase.rpc('check_poll_token', { p_token: token })
    if (error) throw error
    return data === true
  }
  if (!(await isAuthorizedPoll(req.headers.get('authorization'), checkDbToken))) {
    return Response.json({ error: 'Unauthorized' }, { status: 401 })
  }

  const res = ERA2 ? await era2Poll(req) : await legacyPoll()
  // A skipped run (another in progress) is healthy; only errors count as failures.
  await pingHealthcheck(res.ok ? 'success' : 'fail')
  return res
}

const TRIGGERS = new Set(['pg_cron', 'github_actions', 'cloud_scheduler', 'manual'])

/** Era 2: diff the feed against known state and apply it atomically. */
async function era2Poll(req: Request) {
  const header = req.headers.get('x-poll-trigger') ?? ''
  const trigger = TRIGGERS.has(header) ? header : 'unknown'
  const result = await runPoll(
    supabasePollStore(supabase),
    () => fetchAllNpsAlerts(process.env.NPS_API_KEY!),
    parkCode => ({
      park_code: parkCode,
      name: getParkFullName(parkCode),
      designation: getParkDesignation(parkCode),
    }),
    trigger
  )
  if (result.status === 'failed') {
    console.error('Polling error:', result.error)
    // Details stay in the logs and poll_runs; the caller gets a generic body.
    return Response.json({ ok: false, status: 'failed', runId: result.runId }, { status: 500 })
  }
  return Response.json({ ok: true, ...result })
}

/** Era 1: the original upsert-based poller, used until cutover. */
async function legacyPoll() {
  try {
    // Fetch every page and verify the count matches NPS's reported total.
    // Throws (and changes nothing) on any failure or a partial feed.
    const { alerts: allAlerts, total: npsTotal, pages: npsPages } =
      await fetchAllNpsAlerts(process.env.NPS_API_KEY!)
    const npsData = { data: allAlerts }

    let parksInserted = 0
    let alertsInserted = 0
    let alertsUpdated = 0
    let alertsSkipped = 0

    // Track which parks we're processing in this run
    const parksInFeed = new Set<string>()
    for (const alert of npsData.data) {
      parksInFeed.add(alert.parkCode)
    }

    // Step 1: Batch upsert all parks first
    const uniqueParks = Array.from(parksInFeed).map(parkCode => ({
      park_code: parkCode,
      name: getParkFullName(parkCode),
      designation: getParkDesignation(parkCode),
    }))

    if (uniqueParks.length > 0) {
      const { error: upsertError } = await supabase
        .from('parks')
        .upsert(uniqueParks, { onConflict: 'park_code', ignoreDuplicates: false })

      if (upsertError) {
        console.error('Parks upsert error:', upsertError)
        throw upsertError
      }
    }

    // Step 2: Get all park IDs in one query
    const parks = await fetchAllRows<{ id: string; park_code: string }>((from, to) =>
      supabase.from('parks').select('id, park_code').order('id').range(from, to)
    )

    const parkCodeToId = new Map<string, string>()
    parks?.forEach(park => parkCodeToId.set(park.park_code, park.id))

    // Step 3: Get ALL existing active alerts to deactivate those not in current feed
    // Paged: the active set is already past Supabase's 1,000-row default cap.
    const existingAlerts = await fetchAllRows<{
      id: string
      park_id: string
      nps_alert_id: string
      is_active: boolean
    }>((from, to) =>
      supabase
        .from('alerts')
        .select('id, park_id, nps_alert_id, is_active')
        .eq('is_active', true)
        .order('id')
        .range(from, to)
    )

    // Track which alert IDs are in the current NPS feed
    const npsAlertsByPark = new Map<string, Set<string>>()
    for (const alert of npsData.data) {
      if (!npsAlertsByPark.has(alert.parkCode)) {
        npsAlertsByPark.set(alert.parkCode, new Set())
      }
      npsAlertsByPark.get(alert.parkCode)!.add(alert.id)
    }

    // Guard against a short feed: compare with the number of distinct alerts
    // we currently believe are live.
    const activeAlertIds = new Set(existingAlerts.map(a => a.nps_alert_id))
    const skipDeactivation =
      activeAlertIds.size > 0 && npsData.data.length < activeAlertIds.size * MIN_FEED_RATIO
    if (skipDeactivation) {
      console.warn(
        `Feed has ${npsData.data.length} alerts but ${activeAlertIds.size} are active; skipping deactivation`
      )
    }

    let alertsDeactivated = 0
    const parkCodeById = new Map(parks.map(p => [p.id, p.park_code]))

    // Mark ALL active alerts as inactive if they're not in the current NPS feed
    if (!skipDeactivation && existingAlerts.length > 0 && parks.length > 0) {
      const alertsToDeactivate: string[] = []

      for (const alert of existingAlerts) {
        // Get the park code for this alert
        const parkCode = parkCodeById.get(alert.park_id)
        if (!parkCode) continue

        const npsAlertIds = npsAlertsByPark.get(parkCode) || new Set()
        
        // If this alert is not in the current NPS feed, mark it for deactivation
        if (!npsAlertIds.has(alert.nps_alert_id)) {
          alertsToDeactivate.push(alert.id)
        }
      }

      // Batch deactivate all alerts not in current feed. Chunked so the
      // id list stays well inside URL length limits.
      for (let i = 0; i < alertsToDeactivate.length; i += 200) {
        const { error: deactivateError } = await supabase
          .from('alerts')
          .update({ is_active: false })
          .in('id', alertsToDeactivate.slice(i, i + 200))

        if (deactivateError) {
          console.error('Deactivation error:', deactivateError)
          throw deactivateError
        }
      }
      alertsDeactivated = alertsToDeactivate.length
    }

    // Step 4: Prepare alerts for batch insert
    const seenAlerts = new Set<string>()
    const alertsToInsert = []

    for (const alert of npsData.data) {
      const parkId = parkCodeToId.get(alert.parkCode)
      if (!parkId) continue

      const alertKey = `${parkId}:${alert.id}`
      if (seenAlerts.has(alertKey)) {
        alertsSkipped++
        continue
      }
      seenAlerts.add(alertKey)

      alertsToInsert.push({
        park_id: parkId,
        nps_alert_id: alert.id,
        title: alert.title,
        description: alert.description,
        category: alert.category,
        url: alert.url,
        last_updated_by_nps: alert.lastIndexedDate,
        is_active: true,
      })
    }

    // Step 5: Batch upsert alerts - insert new ones, update existing to is_active=true
    if (alertsToInsert.length > 0) {
      const { error } = await supabase
        .from('alerts')
        .upsert(alertsToInsert, {
          onConflict: 'park_id,nps_alert_id,last_updated_by_nps',
          ignoreDuplicates: false
        })

      if (error) {
        console.error('Upsert error:', error)
        throw error
      }

      // Report the count of alerts we processed
      alertsInserted = alertsToInsert.length
      alertsUpdated = 0
    }

    parksInserted = uniqueParks.length

    return Response.json({
      ok: true,
      stats: {
        parksProcessed: parksInserted,
        alertsInserted,
        alertsUpdated,
        alertsSkipped,
        alertsDeactivated,
        deactivationSkipped: skipDeactivation,
        totalAlerts: npsData.data.length,
        npsTotal,
        npsPages,
      },
    })
  } catch (err) {
    console.error('Polling error:', err)
    return Response.json(
      { error: 'Polling failed' },
      { status: 500 }
    )
  }
}
