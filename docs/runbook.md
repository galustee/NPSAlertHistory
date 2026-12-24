# Operations runbook

Five things can go wrong in production. Each section says how you find out,
what to do, and how to confirm it is fixed.

Monitoring in place:

- **Dead-man's switch.** `/api/poll` pings `HEALTHCHECK_PING_URL` after each
  run (`/fail` on error). The monitor alerts when no successful ping arrives
  for 45 minutes.
- **Uptime.** An external monitor checks `/api/health`. It returns 503 when
  the database does not answer or, once era 2 is live, when the last
  successful poll is older than 45 minutes.
- **Vercel logs** for `/api/poll` (Project > Logs, filter by path).

## 1. The poller stopped

**Detect.** Dead-man's switch email, or `/api/health` shows `"poll": "stale"`.

**Act.**
1. Run it by hand to see the error:
   `curl -X POST https://landlog.io/api/poll -H "Authorization: Bearer $CRON_SECRET" -H "X-Poll-Trigger: manual"`.
2. `401`: `CRON_SECRET` differs between the scheduler and Vercel. Re-set it
   in both places (see section 4 for where it lives).
3. `500`: read the Vercel log line `Polling error:` (era 2 also stores it in
   `poll_runs.error`). An NPS error means NPS is down or the key is revoked; see
   section 2.
4. Succeeds by hand but not on schedule: check the schedulers.
   `select * from cron.job_run_details order by start_time desc limit 10;`
   for pg_cron, and Actions > Poll NPS Alerts for the GitHub fallback.

5. `402`: Vercel paused the project for going over a plan limit or the spend
   budget. Every page shows "This deployment is temporarily paused". Vercel >
   Usage and Spend Management say which; resume the project there. It happened
   on Dec 22, 2026, and 21 hours went unrecorded.

**Backups.** Two collectors run without the site and write the same tables.
`poll_runs.trigger` says which one made each run.
- `supabase_backup`: pg_cron checks four times an hour and calls the
  `poll-backup` Edge Function when the last good poll is over 20 minutes old.
  Code in `supabase/functions/poll-backup`; test with
  `select public.run_backup_poll(true);`.
- `github_direct`: the Poll NPS Alerts workflow, when the site doesn't answer.
  It also opens a `site-down` issue, which emails the owner, and closes it on
  recovery. Test by running the workflow with "pretend site down". GitHub only
  runs this workflow a few times a day, so the email can be hours late.

Both use `NPS_API_KEY` if set (Edge Function secret, GitHub secret). Otherwise
they use NPS's shared trial key, which allows only 50 requests a day per address
(about 25 polls).

**Confirm.** The monitor shows a fresh ping; `/api/health` returns 200.

## 2. NPS changed or broke its API

**Detect.** Polls fail with `NPS API error`, `no data array`, `no valid total`
or `feed incomplete`. The poller refuses partial feeds on purpose, so nothing
is marked removed while NPS is misbehaving.

**Act.**
1. Fetch one page yourself:
   `curl -H "X-Api-Key: $NPS_API_KEY" "https://developer.nps.gov/api/v1/alerts?limit=5"`.
2. HTTP 401 or 403: the key was revoked or rate limited; request a new key at
   nps.gov/subjects/developer and update `NPS_API_KEY` in Vercel.
3. A changed response shape: update `lib/nps.ts` and its tests
   (`tests/nps.test.ts`), then deploy through a pull request.
4. An outage: wait. Missed polls cannot be recovered, so note the gap in
   `docs/methodology.md` if it lasts more than a few hours.

**Confirm.** A manual poll returns `ok: true`.

## 3. A bad migration

**Detect.** Errors right after a schema change, or reconciliation queries in
`supabase/checks.sql` fail.

**Act.**
1. Pause polling (`select cron.unschedule('poll-nps-alerts');` and disable the
   GitHub workflow) so nothing writes to a broken schema.
2. If the migration has a documented rollback (see `docs/era2-cutover.md`),
   run it. Otherwise restore the latest backup (below) into a new scratch
   project, compare, and copy back what is needed.
3. Re-enable polling.

**Prevent.** Rehearse every migration on a restored copy first; never edit
the schema by hand in the dashboard.

## 4. A key leaked

**Detect.** GitHub secret scanning alert, a key seen in a log or screenshot,
or unexpected writes.

**Act.** Rotate the leaked key, then update every place it lives:

| Secret | Rotate in | Used by |
|---|---|---|
| `SUPABASE_SERVICE_KEY` | Supabase > Project Settings > API Keys | Vercel env, local `.env.local` |
| `CRON_SECRET` | `openssl rand -hex 32` | Vercel env, GitHub secret `CRON_SECRET` |
| pg_cron poll token | `delete from vault.secrets where name = 'cron_secret';` then rerun `supabase/migrations/20261213000000_schedule_poll_with_pg_cron.sql` (generates a new one) | Supabase Vault `cron_secret`, checked by `check_poll_token()`; separate from `CRON_SECRET` |
| `NPS_API_KEY` | nps.gov developer site | Vercel env, GitHub secret and Supabase Edge Function secret (backup collectors), local `.env.local` |
| `BACKUP_DATABASE_URL` | Supabase > Database > reset password | GitHub secret |

Redeploy on Vercel after changing its environment variables (they apply to
new deployments only).

**Confirm.** The old value returns 401 or is rejected; a manual poll succeeds
with the new one.

## Backups and restore

`.github/workflows/backup.yml` runs every Monday and uploads an encrypted
`pg_dump` (custom format) as a workflow artifact kept for 90 days. Run it any
time from Actions > Weekly database backup > Run workflow.

Restore:

```bash
# 1. Download the artifact from the workflow run and unzip it.
# 2. Decrypt with the passphrase stored as BACKUP_PASSPHRASE.
gpg --decrypt --output landlog.dump landlog-<timestamp>.dump.gpg
# 3. Restore into an empty database (a scratch Supabase project or local Postgres 17).
pg_restore --no-owner --no-privileges --dbname "$TARGET_DATABASE_URL" landlog.dump
# 4. Check row counts against production.
psql "$TARGET_DATABASE_URL" -c "select count(*) from parks;" -c "select count(*) from alerts;"
```

Restore into production only after pausing polling, and only from a dump you
have restored somewhere else first.

## 5. Supabase egress is climbing

The free plan allows 5 GB a month. Over that, Supabase starts a grace period
and then answers every request with HTTP 402.

**Detect.** Supabase > organization > Usage > Egress per day. Normal is about
20 MB a day for the live site plus the poller, and more on days when previews
are being used, since each preview environment keeps its own cache.

**Act.**
1. Supabase > Observability > Query Performance, sorted by calls. Pages should
   only cause the few queries in `lib/archive.ts`. Any other `alerts_compat`
   query with a high call count is a page reading the database directly; move it
   onto the shared copy.
2. If the `fetched_at` range queries run far more than about a dozen times a
   day, look in the Vercel logs for `items over 2MB can not be cached`. A month
   has outgrown the cache limit and needs a smaller range in
   `lib/archive-merge.ts`.
3. Vercel > Firewall > Traffic shows which crawlers are responsible.

After changing old rows by hand, pages keep the previous copy until the next
day (01:00 UTC). Redeploying does not clear it; purge the data cache in Vercel
to see the change sooner.

**Confirm.** The next full day on the egress chart is back to normal.
