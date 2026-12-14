/**
 * D2: convert alerts_legacy into the era 2 tables (plan 2, "Backfill and cleanup").
 *
 *   DATABASE_URL=... NPS_API_KEY=... npx tsx scripts/backfill-era1.ts            # dry run, rolls back
 *   DATABASE_URL=... NPS_API_KEY=... npx tsx scripts/backfill-era1.ts --commit   # writes
 *
 * Options:
 *   --commit           commit the transaction (default: report and roll back)
 *   --feed-file <path> use a saved NPS feed JSON ({ data: [...] }) instead of fetching
 *   --reset            delete earlier backfill output (era 'legacy') first; refused once era 2 polls exist
 *
 * Reads alerts_legacy and never writes to it. Runs in one transaction, so a
 * failed check leaves the database unchanged. Requires the era 2 migration.
 */
import { readFileSync } from 'node:fs'
import { randomUUID } from 'node:crypto'
import pg from 'pg'
import { buildBackfill, inferRuns, type LegacyRow, type LegacyRun } from '../lib/backfill'
import { fetchAllNpsAlerts, type NPSAlert } from '../lib/nps'

const args = process.argv.slice(2)
const COMMIT = args.includes('--commit')
const RESET = args.includes('--reset')
const feedFileIdx = args.indexOf('--feed-file')
const FEED_FILE = feedFileIdx >= 0 ? args[feedFileIdx + 1] : null
const RUNS_CSV = process.env.RUNS_CSV ?? 'data/github-poll-runs.csv'

function parseRunsCsv(path: string) {
  const [header, ...lines] = readFileSync(path, 'utf8').trim().split('\n')
  const cols = header.split(',')
  return lines.map(line => {
    const vals = line.split(',').map(v => v.replace(/^"|"$/g, ''))
    const r = Object.fromEntries(cols.map((c, i) => [c, vals[i]]))
    return {
      github_run_id: Number(r.run_id),
      started_at: new Date(r.run_started_at || r.created_at).toISOString(),
      ok: r.conclusion === 'success',
    }
  })
}

async function loadFeed(): Promise<NPSAlert[]> {
  if (FEED_FILE) return (JSON.parse(readFileSync(FEED_FILE, 'utf8')) as { data: NPSAlert[] }).data
  if (!process.env.NPS_API_KEY) throw new Error('Set NPS_API_KEY or pass --feed-file')
  return (await fetchAllNpsAlerts(process.env.NPS_API_KEY)).alerts
}

async function insertJson(client: pg.PoolClient, table: string, columns: string, rows: unknown[]) {
  for (let i = 0; i < rows.length; i += 2000) {
    await client.query(
      `insert into ${table} (${columns}) select ${columns} from jsonb_populate_recordset(null::${table}, $1::jsonb)`,
      [JSON.stringify(rows.slice(i, i + 2000))]
    )
  }
}

export async function backfill(client: pg.PoolClient, feed: NPSAlert[], runsCsv = RUNS_CSV, reset = RESET) {
  const log: string[] = []
  const say = (s: string) => { log.push(s); console.log(s) }

  const { rows: [{ era2 }] } = await client.query(
    `select count(*)::int as era2 from poll_runs where era = 'era2'`
  )
  const { rows: [{ existing }] } = await client.query(`select count(*)::int as existing from alerts`)
  if (existing > 0 && !reset) throw new Error(`alerts already has ${existing} rows; pass --reset to redo the backfill`)
  if (reset) {
    if (era2 > 0) throw new Error('era 2 polls exist; refusing to reset')
    await client.query(`delete from alert_events; delete from alert_versions; delete from alerts;
                        delete from poll_runs where era = 'legacy';`)
  }

  await client.query('lock table alerts_legacy in share mode')
  // Legacy columns may be `timestamp` (no zone); Supabase writes them in UTC.
  // Read both kinds as UTC ISO strings.
  await client.query(`set local timezone = 'UTC'`)
  const iso = (col: string) =>
    `to_char(${col}::timestamptz at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')`
  const { rows: legacy } = await client.query<LegacyRow>(
    `select id::text, park_id::text, nps_alert_id, title, description, category, url,
            ${iso('last_updated_by_nps')} as last_updated_by_nps, is_active, ${iso('fetched_at')} as fetched_at
     from alerts_legacy`
  )
  say(`Legacy rows: ${legacy.length}`)

  // Poll runs: GitHub history where it exists, inferred before that.
  const ghRuns = parseRunsCsv(runsCsv)
  const firstGh = ghRuns.reduce((m, r) => (r.started_at < m ? r.started_at : m), '9999')
  const inferred = inferRuns(legacy.map(r => r.fetched_at), firstGh)
  // Supabase Cron polls (from Dec 13, 2026), when pg_cron is installed.
  const { rows: [{ hasCron }] } = await client.query(
    `select to_regclass('cron.job_run_details') is not null as "hasCron"`
  )
  const cronRuns: Array<{ started_at: string; ok: boolean }> = hasCron
    ? (await client.query(
        `select ${iso('d.start_time')} as started_at, d.status = 'succeeded' as ok
         from cron.job_run_details d
         -- Match on the command, not cron.job: unscheduling deletes the job row.
         where d.command like '%poll_url%'`
      )).rows
    : []
  const runs: LegacyRun[] = [
    ...inferred.map(s => ({ started_at: s, ok: true })),
    ...ghRuns.map(r => ({ started_at: r.started_at, ok: r.ok })),
    ...cronRuns,
  ]
  await insertJson(client, 'poll_runs', 'started_at, status, trigger, era, inferred, github_run_id', [
    ...inferred.map(s => ({ started_at: s, status: 'ok', trigger: 'inferred', era: 'legacy', inferred: true, github_run_id: null })),
    ...ghRuns.map(r => ({ started_at: r.started_at, status: r.ok ? 'ok' : 'failed', trigger: 'github_actions', era: 'legacy', inferred: false, github_run_id: r.github_run_id })),
    ...cronRuns.map(r => ({ started_at: r.started_at, status: r.ok ? 'ok' : 'failed', trigger: 'pg_cron', era: 'legacy', inferred: false, github_run_id: null })),
  ])
  say(`Poll runs: ${ghRuns.length} from GitHub (from ${firstGh}), ${cronRuns.length} from pg_cron, ${inferred.length} inferred before that`)

  const lastLegacyPoll = runs.filter(r => r.ok).reduce((m, r) => (r.started_at > m ? r.started_at : m), '')
  const maxFetched = legacy.reduce((m, r) => (r.fetched_at > m ? r.fetched_at : m), '')
  const lastPoll = lastLegacyPoll > maxFetched ? lastLegacyPoll : maxFetched

  // Which alerts are live at cutover.
  const { rows: parks } = await client.query<{ id: string; park_code: string }>(`select id::text, park_code from parks`)
  const parkId = new Map(parks.map(p => [p.park_code, p.id]))
  const currentKeys = new Set(
    feed.flatMap(a => (parkId.has(a.parkCode) ? [`${parkId.get(a.parkCode)}:${a.id}`] : []))
  )

  const result = buildBackfill(legacy, runs, currentKeys, lastPoll)

  const alertRows: unknown[] = []
  const versionRows: unknown[] = []
  const eventRows: unknown[] = []
  for (const a of result.alerts) {
    const alertId = randomUUID()
    const versionIds = a.versions.map(() => randomUUID())
    alertRows.push({
      id: alertId, park_id: a.park_id, nps_alert_id: a.nps_alert_id,
      first_seen_at: a.first_seen_at, last_seen_at: a.last_seen_at, removed_at: a.removed_at,
      is_current: a.is_current, first_seen_censored: a.first_seen_censored, missed_at: null,
      current_version_id: versionIds[versionIds.length - 1], version_count: a.versions.length, era: 'legacy',
    })
    a.versions.forEach((v, i) => versionRows.push({
      id: versionIds[i], alert_id: alertId, seq: v.seq, content_hash: v.content_hash,
      title: v.title, description: v.description, category: v.category, url: v.url,
      nps_last_indexed_date: v.nps_date, first_seen_at: v.first_seen_at, last_seen_at: v.last_seen_at,
      raw: null, era: 'legacy',
    }))
    for (const e of a.events) eventRows.push({
      alert_id: alertId, type: e.type, occurred_at: e.occurred_at, not_before: e.not_before,
      version_id: versionIds[e.version_seq - 1], poll_run_id: null, era: 'legacy',
    })
  }

  await insertJson(client, 'alerts',
    'id, park_id, nps_alert_id, first_seen_at, last_seen_at, removed_at, is_current, first_seen_censored, missed_at, current_version_id, version_count, era',
    alertRows)
  await insertJson(client, 'alert_versions',
    'id, alert_id, seq, content_hash, title, description, category, url, nps_last_indexed_date, first_seen_at, last_seen_at, raw, era',
    versionRows)
  await insertJson(client, 'alert_events',
    'alert_id, type, occurred_at, not_before, version_id, poll_run_id, era', eventRows)

  // Reconcile.
  const distinctLegacy = new Set(legacy.map(r => `${r.park_id}:${r.nps_alert_id}`)).size
  const { rows: [counts] } = await client.query(
    `select (select count(*)::int from alerts) as alerts, (select count(*)::int from alert_versions) as versions,
            (select count(*)::int from alerts where is_current) as current,
            (select count(*)::int from alerts where first_seen_censored) as censored,
            (select count(*)::int from alert_events) as events`
  )
  say(`Alerts: ${counts.alerts} (legacy distinct: ${distinctLegacy}); current at cutover: ${counts.current}; censored: ${counts.censored}`)
  say(`Versions: ${counts.versions}; collapsed duplicates: ${result.collapsed}; events: ${counts.events}`)
  if (counts.alerts !== distinctLegacy) throw new Error('alert count does not match legacy distinct alerts')
  if (counts.versions + result.collapsed !== legacy.length) throw new Error('versions + collapsed != legacy rows')

  const checks = readFileSync('supabase/checks.sql', 'utf8').split(/;\s*\n/).map(s => s.trim()).filter(s => /\bselect\b/i.test(s))
  for (const check of checks) {
    const { rows } = await client.query(check)
    if (rows.length) throw new Error(`check failed (${rows.length} rows):\n${check}`)
  }
  say(`All ${checks.length} invariant checks pass.`)
  return { counts, collapsed: result.collapsed, log }
}

async function main() {
  if (!process.env.DATABASE_URL) throw new Error('Set DATABASE_URL')
  const feed = await loadFeed()
  console.log(`NPS feed at cutover: ${feed.length} alerts`)
  const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL })
  const client = await pool.connect()
  try {
    await client.query('begin')
    await backfill(client, feed)
    if (COMMIT) {
      await client.query('commit')
      console.log('Committed.')
    } else {
      await client.query('rollback')
      console.log('Dry run: rolled back. Pass --commit to write.')
    }
  } catch (err) {
    await client.query('rollback').catch(() => {})
    throw err
  } finally {
    client.release()
    await pool.end()
  }
}

if (process.argv[1]?.endsWith('backfill-era1.ts')) {
  main().catch(err => { console.error(err); process.exit(1) })
}
