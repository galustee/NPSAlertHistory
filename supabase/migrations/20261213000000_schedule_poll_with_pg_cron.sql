-- D0: call /api/poll every 15 minutes from inside Supabase (pg_cron + pg_net).
-- GitHub Actions `schedule` has fallen to ~2 runs a day; this replaces it as
-- the primary trigger. The GitHub workflow stays on as a fallback.
--
-- NOT APPLIED AUTOMATICALLY. Before running this in the SQL editor:
--   1. Database > Extensions: enable pg_cron and pg_net (or let the lines below do it).
--   2. Store the two secrets in Vault (Project Settings > Vault, or SQL):
--        select vault.create_secret('https://landlog.io/api/poll', 'poll_url');
--        select vault.create_secret('<CRON_SECRET value>', 'cron_secret');
--      The values never appear in this file or in git.
--   3. Run this file. Check runs with:
--        select * from cron.job_run_details order by start_time desc limit 20;
--        select * from net._http_response order by created desc limit 20;

create extension if not exists pg_cron;
create extension if not exists pg_net;

-- Re-runnable: drop the job if it already exists.
select cron.unschedule(jobid) from cron.job where jobname = 'poll-nps-alerts';

select cron.schedule(
  'poll-nps-alerts',
  '*/15 * * * *',
  $$
  select net.http_get(
    url := (select decrypted_secret from vault.decrypted_secrets where name = 'poll_url'),
    headers := jsonb_build_object(
      'Authorization',
      'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'cron_secret'),
      'X-Poll-Trigger', 'pg_cron'
    ),
    timeout_milliseconds := 60000
  );
  $$
);
