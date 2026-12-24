// Backup collector. Runs inside Supabase, so it keeps the record going when the
// website (which runs the regular poll) is paused or broken. pg_cron calls it
// when the last successful poll is too old; see
// supabase/migrations/20261224000000_backup_collector.sql.
//
// Deploy: `npm run build:edge`, then paste dist/poll-backup.js into Supabase >
// Edge Functions > poll-backup, with "Verify JWT" off (it checks the Vault
// token itself). Optional secret: NPS_API_KEY.
import { createClient } from '@supabase/supabase-js'
import { isAuthorizedPoll } from '../../../lib/cron-auth'
import { fetchAllNpsAlerts } from '../../../lib/nps'
import { backupPoll, TRIAL_KEY } from '../../../lib/poll-backup'
import { supabasePollStore } from '../../../lib/poll-store-supabase'

declare const Deno: {
  env: { get(name: string): string | undefined }
  serve(handler: (req: Request) => Promise<Response>): void
}

const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
  auth: { persistSession: false },
})

Deno.serve(async (req) => {
  const checkToken = async (token: string) => {
    const { data, error } = await db.rpc('check_poll_token', { p_token: token })
    if (error) throw error
    return data === true
  }
  if (!(await isAuthorizedPoll(req.headers.get('authorization'), checkToken, ''))) {
    return Response.json({ error: 'Unauthorized' }, { status: 401 })
  }

  const { data, error } = await db
    .from('poll_runs')
    .select('started_at')
    .eq('status', 'ok')
    .order('started_at', { ascending: false })
    .limit(1)
    .maybeSingle()
  if (error) return Response.json({ status: 'failed', error: 'database' }, { status: 500 })

  const result = await backupPoll({
    store: supabasePollStore(db),
    lastOkAt: data?.started_at ?? null,
    fetchFeed: () => fetchAllNpsAlerts(Deno.env.get('NPS_API_KEY') || TRIAL_KEY),
    trigger: 'supabase_backup',
    force: new URL(req.url).searchParams.get('force') === '1',
  })
  console.log(JSON.stringify(result))
  return Response.json(result, { status: result.status === 'failed' ? 500 : 200 })
})
