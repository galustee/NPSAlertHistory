-- D0: call /api/poll every 15 minutes from inside Supabase (pg_cron + pg_net).
-- GitHub Actions `schedule` has fallen to ~2 runs a day; this replaces it as
-- the primary trigger. The GitHub workflow stays on as a fallback.
--
-- Run in the SQL editor. Re-runnable. No secret is typed anywhere:
--   * `cron_secret` is generated here with gen_random_bytes and stored in Vault.
--     /api/poll accepts it through check_poll_token(), callable only by the
--     service role, alongside the CRON_SECRET env var used by GitHub Actions.
--   * `poll_url` defaults to https://landlog.io/api/poll.
-- To rotate the token: delete the `cron_secret` row from vault.secrets and rerun.
-- Check runs with:
--   select * from cron.job_run_details order by start_time desc limit 20;
--   select status_code, created from net._http_response order by created desc limit 20;

create extension if not exists pg_cron;
create extension if not exists pg_net;
create extension if not exists pgcrypto with schema extensions;

do $$
begin
  if not exists (select 1 from vault.secrets where name = 'cron_secret') then
    perform vault.create_secret(encode(extensions.gen_random_bytes(32), 'hex'), 'cron_secret',
                                'Bearer token pg_cron sends to /api/poll');
  end if;
  if not exists (select 1 from vault.secrets where name = 'poll_url') then
    perform vault.create_secret('https://landlog.io/api/poll', 'poll_url', 'Poll endpoint for pg_cron');
  end if;
end $$;

-- Lets the API check the token without ever holding it in an env var.
create or replace function public.check_poll_token(p_token text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from vault.decrypted_secrets
    where name = 'cron_secret' and decrypted_secret = p_token
  );
$$;
revoke all on function public.check_poll_token(text) from public, anon, authenticated;
grant execute on function public.check_poll_token(text) to service_role;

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
