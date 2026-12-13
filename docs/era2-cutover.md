# Era 2 cutover runbook (plan 2, phases D0 to D2)

Everything below touches production and is run by hand, in order. Steps 1 to 3
are D0 and can happen any time. Steps 4 to 10 are the D2 cutover and should
happen in one sitting (about 30 minutes).

You need, from Supabase > Project Settings: the **database connection string**
(`DATABASE_URL`, session pooler or direct), `SUPABASE_URL` and the
**service role key**; plus `NPS_API_KEY` and `CRON_SECRET`.

## D0: stop the loss

1. **Back up.** `DATABASE_URL=... ./scripts/backup-db.sh`, then copy the file
   in `backups/` somewhere outside Supabase.
2. **Schedule polls from Supabase.** In the SQL editor:
   ```sql
   select vault.create_secret('https://landlog.io/api/poll', 'poll_url');
   select vault.create_secret('<CRON_SECRET>', 'cron_secret');
   ```
   Then run `supabase/migrations/20261213000000_schedule_poll_with_pg_cron.sql`.
   Check after 30 minutes:
   ```sql
   select status, start_time from cron.job_run_details order by start_time desc limit 5;
   select status_code, created from net._http_response order by created desc limit 5;
   ```
   If pg_cron is not available on the plan, use Google Cloud Scheduler with the
   same URL and headers (`Authorization: Bearer <CRON_SECRET>`, `X-Poll-Trigger: cloud_scheduler`).
3. **After 3 days at ~96 polls a day**, change `poll-alerts.yml` to hourly
   (`0 * * * *`) as a fallback.

## D2: cutover

4. **Rehearse first (recommended).** Restore the backup into a scratch
   Supabase project or local Postgres and run steps 6 to 8 there:
   `pg_restore --no-owner -d <scratch url> backups/<file>.dump`.
5. **Fresh backup** minutes before: `./scripts/backup-db.sh`.
6. **Pause polling:** `select cron.unschedule('poll-nps-alerts');` and disable the
   GitHub workflow (Actions > Poll NPS Alerts > Disable).
7. **Migrate:** run `supabase/migrations/20261214000000_era2_schema.sql` in the SQL
   editor. It renames `alerts` to `alerts_legacy` and makes it read-only. The
   site shows errors from here until step 9.
8. **Backfill:** dry run first, then commit.
   ```bash
   DATABASE_URL=... NPS_API_KEY=... npx tsx scripts/backfill-era1.ts
   DATABASE_URL=... NPS_API_KEY=... npx tsx scripts/backfill-era1.ts --commit
   ```
   It prints the reconciliation (alerts equal legacy distinct alerts; versions
   plus collapsed duplicates equal legacy rows) and fails, changing nothing,
   if any check in `supabase/checks.sql` returns rows.
   Then seed parks: `SUPABASE_URL=... SUPABASE_SERVICE_KEY=... NPS_API_KEY=... npx tsx scripts/seed-parks.ts --commit`.
9. **Switch the code:** in Vercel, set `DATA_MODEL=era2` and redeploy.
10. **Resume polling:** re-run the pg_cron migration and re-enable the GitHub
    workflow. Record the time of the first `ok` era 2 run in `poll_runs`: that
    is the start of era 2.

Check afterwards: `select * from poll_runs where era = 'era2' order by id desc limit 5;`
and run each query in `supabase/checks.sql` (all must return no rows).

## Rolling back

Before step 9 nothing user-visible depends on the new tables. To undo step 7:
```sql
begin;
drop view if exists alerts_compat, alert_poll_state;
drop function if exists apply_poll(bigint, bigint, jsonb, jsonb, int);
drop table if exists alert_events, alert_versions cascade;
drop table if exists alerts cascade;
drop table if exists poll_runs;
alter table alerts_legacy rename to alerts;
grant insert, update, delete on alerts to service_role;
alter table alerts disable row level security;
commit;
```
After step 9, unset `DATA_MODEL` and redeploy first.
