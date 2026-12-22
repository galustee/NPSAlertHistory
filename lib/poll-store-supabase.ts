import type { SupabaseClient } from '@supabase/supabase-js'
import type { KnownAlert } from './diff-snapshot'
import type { PollStore } from './poller'
import { fetchAllRows } from './supabase-paging'

// A run still marked running after this long is assumed dead (the function
// timeout is 60 s), so it does not block later polls.
const STALE_RUN_MS = 5 * 60 * 1000

export function supabasePollStore(db: SupabaseClient): PollStore {
  return {
    async startRun(trigger) {
      const { data, error } = await db
        .from('poll_runs')
        .insert({ trigger, status: 'running' })
        .select('id, started_at')
        .single()
      if (error) throw error
      return data
    },

    async otherRunInProgress(runId) {
      const since = new Date(Date.now() - STALE_RUN_MS).toISOString()
      const { count, error } = await db
        .from('poll_runs')
        .select('id', { count: 'exact', head: true })
        .eq('status', 'running')
        .lt('id', runId)
        .gte('started_at', since)
      if (error) throw error
      return (count ?? 0) > 0
    },

    async latestOkRun() {
      const { data, error } = await db
        .from('poll_runs')
        .select('id, fetched')
        .eq('status', 'ok')
        .order('started_at', { ascending: false })
        .order('id', { ascending: false })
        .limit(1)
        .maybeSingle()
      if (error) throw error
      return data
    },

    async loadCurrent() {
      return fetchAllRows<KnownAlert>((from, to) =>
        db.from('alert_poll_state').select('*').eq('is_current', true).order('alert_id').range(from, to)
      )
    },

    async loadByNpsId(npsAlertIds) {
      const known: KnownAlert[] = []
      // Chunked so the id list stays well inside URL length limits.
      for (let i = 0; i < npsAlertIds.length; i += 100) {
        const ids = npsAlertIds.slice(i, i + 100)
        known.push(
          ...(await fetchAllRows<KnownAlert>((from, to) =>
            db.from('alert_poll_state').select('*').in('nps_alert_id', ids).order('alert_id').range(from, to)
          ))
        )
      }
      return known
    },

    async applyPoll({ runId, baseRunId, diff, parks, npsTotal }) {
      const { data, error } = await db.rpc('apply_poll', {
        p_run_id: runId,
        p_base_run_id: baseRunId,
        p_diff: diff,
        p_parks: parks,
        p_nps_total: npsTotal,
      })
      if (error) throw new Error(`apply_poll: ${error.message}`)
      return data as Record<string, number>
    },

    async finishRun(runId, status, message) {
      const { error } = await db
        .from('poll_runs')
        .update({ status, error: message, finished_at: new Date().toISOString() })
        .eq('id', runId)
      if (error) throw error
    },
  }
}
