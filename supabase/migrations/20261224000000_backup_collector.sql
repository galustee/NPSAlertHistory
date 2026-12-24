-- Backup collector: when the last successful poll is over 20 minutes old, call
-- the poll-backup Edge Function, which polls NPS without the website.
-- On Dec 22-24, 2026 Vercel paused the site and 21 hours went unrecorded,
-- because the only collector ran inside it.
--
-- Run in the SQL editor after deploying supabase/functions/poll-backup.
-- Re-runnable. Uses the same Vault token as the regular poll.
--   Turn off:  select cron.unschedule('poll-nps-alerts-backup');
--   Test now:  select public.run_backup_poll(true);

create or replace function public.run_backup_poll(p_force boolean default false)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not p_force and exists (
    select 1 from public.poll_runs
    where status = 'ok' and started_at > now() - interval '20 minutes'
  ) then
    return null;
  end if;
  return net.http_post(
    url := 'https://gsfrscghtfxqdrfiasqz.supabase.co/functions/v1/poll-backup'
           || case when p_force then '?force=1' else '' end,
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization',
      'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'cron_secret')
    ),
    body := '{}'::jsonb,
    timeout_milliseconds := 60000
  );
end;
$$;
revoke all on function public.run_backup_poll(boolean) from public, anon, authenticated, service_role;

select cron.unschedule(jobid) from cron.job where jobname = 'poll-nps-alerts-backup';

-- Seven minutes after each regular poll, so a missed one is picked up then.
select cron.schedule('poll-nps-alerts-backup', '7,22,37,52 * * * *', $$select public.run_backup_poll()$$);
