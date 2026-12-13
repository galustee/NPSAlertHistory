import { supabase } from '@/lib/supabase'
import { ERA2 } from '@/lib/data-model'

export const dynamic = 'force-dynamic'

/** A poll older than this means the collector has stopped. */
const STALE_AFTER_MINUTES = 45

/**
 * Health for uptime monitors: 200 when the database answers and (in era 2)
 * the last successful poll is recent; 503 otherwise. Era 1 has no run log, so
 * poll freshness there is reported as unknown and covered by the
 * dead-man's-switch ping in /api/poll instead.
 */
export async function GET() {
  const headers = { 'Cache-Control': 'no-store' }
  const started = Date.now()

  const { error: dbError } = await supabase.from('parks').select('id', { head: true, count: 'exact' }).limit(1)
  const dbMs = Date.now() - started
  if (dbError) {
    console.error('Health check database error:', dbError)
    return Response.json({ status: 'down', database: 'error' }, { status: 503, headers })
  }

  if (!ERA2) {
    return Response.json(
      { status: 'ok', database: 'ok', databaseMs: dbMs, dataModel: 'legacy', lastSuccessfulPollAt: null, poll: 'unknown' },
      { headers }
    )
  }

  const { data: run, error: runError } = await supabase
    .from('poll_runs')
    .select('started_at, finished_at')
    .eq('status', 'ok')
    .order('started_at', { ascending: false })
    .limit(1)
    .maybeSingle()
  if (runError) {
    console.error('Health check poll_runs error:', runError)
    return Response.json({ status: 'down', database: 'ok', poll: 'error' }, { status: 503, headers })
  }

  const lastAt = run?.finished_at ?? run?.started_at ?? null
  const ageMinutes = lastAt ? Math.round((Date.now() - new Date(lastAt).getTime()) / 60000) : null
  const stale = ageMinutes === null || ageMinutes > STALE_AFTER_MINUTES
  return Response.json(
    {
      status: stale ? 'stale' : 'ok',
      database: 'ok',
      databaseMs: dbMs,
      dataModel: 'era2',
      lastSuccessfulPollAt: lastAt,
      pollAgeMinutes: ageMinutes,
      poll: stale ? 'stale' : 'ok',
    },
    { status: stale ? 503 : 200, headers }
  )
}
