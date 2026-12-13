-- D1/D2: era 2 data model (plan 2, "Target schema").
--
-- Apply at cutover only, together with deploying the matching code, after a
-- fresh backup. It renames the current `alerts` table to `alerts_legacy`
-- (kept read-only and untouched) and creates:
--   alerts          one row per NPS alert
--   alert_versions  one row per distinct wording of an alert
--   alert_events    append-only log: appeared, edited, removed, reappeared
--   poll_runs       one row per poll attempt
-- plus `apply_poll()`, which applies one poll's diff in a single transaction,
-- and `alerts_compat`, a view with the legacy row shape so the existing pages
-- keep working until the UI is rewritten.

begin;

-- 1. Keep the legacy table, read-only. -------------------------------------
alter table public.alerts rename to alerts_legacy;
revoke insert, update, delete, truncate on public.alerts_legacy from anon, authenticated, service_role;
alter table public.alerts_legacy enable row level security;
comment on table public.alerts_legacy is
  'Era 1 (Jan 3, 2026 to cutover) version rows from the original poller. Read-only; source for the backfill.';

-- 2. Parks: metadata from the NPS /parks endpoint. -------------------------
alter table public.parks
  add column if not exists states text,
  add column if not exists latitude double precision,
  add column if not exists longitude double precision,
  add column if not exists timezone text,
  add column if not exists designation_group text,
  add column if not exists updated_at timestamptz;

-- 3. Poll runs. ------------------------------------------------------------
create table public.poll_runs (
  id bigint generated always as identity primary key,
  started_at timestamptz not null default now(),
  finished_at timestamptz,
  status text not null default 'running'
    check (status in ('running', 'ok', 'failed', 'skipped')),
  trigger text not null default 'unknown',
  era text not null default 'era2' check (era in ('legacy', 'era2')),
  -- Era 1 runs inferred from fetched_at clusters rather than GitHub's history.
  inferred boolean not null default false,
  github_run_id bigint unique,
  nps_total int,
  fetched int,
  appeared int,
  edited int,
  removed int,
  reappeared int,
  removals_skipped boolean,
  error text
);
create index poll_runs_ok_started_idx on public.poll_runs (started_at desc) where status = 'ok';

-- 4. Alerts, versions, events. ---------------------------------------------
create table public.alerts (
  id uuid primary key default gen_random_uuid(),
  park_id uuid not null references public.parks(id),
  nps_alert_id text not null,
  first_seen_at timestamptz not null,
  last_seen_at timestamptz not null,
  removed_at timestamptz,
  is_current boolean not null default true,
  -- True when the alert was already live when collection began (Jan 3, 2026).
  first_seen_censored boolean not null default false,
  -- Start of the first successful poll that missed this alert; a second miss removes it.
  missed_at timestamptz,
  current_version_id uuid,
  version_count int not null default 0,
  era text not null check (era in ('legacy', 'era2')),
  unique (park_id, nps_alert_id)
);
create index alerts_current_idx on public.alerts (park_id) where is_current;

create table public.alert_versions (
  id uuid primary key default gen_random_uuid(),
  alert_id uuid not null references public.alerts(id) on delete cascade,
  seq int not null,
  content_hash text not null,
  title text not null,
  description text,
  category text,
  url text,
  nps_last_indexed_date date,
  first_seen_at timestamptz not null,
  last_seen_at timestamptz not null,
  raw jsonb,
  era text not null check (era in ('legacy', 'era2')),
  unique (alert_id, seq)
);

alter table public.alerts
  add constraint alerts_current_version_fk
  foreign key (current_version_id) references public.alert_versions(id) deferrable initially deferred;

create table public.alert_events (
  id bigint generated always as identity primary key,
  alert_id uuid not null references public.alerts(id) on delete cascade,
  type text not null check (type in ('appeared', 'edited', 'removed', 'reappeared')),
  -- The change happened in the window (not_before, occurred_at].
  occurred_at timestamptz not null,
  not_before timestamptz,
  version_id uuid references public.alert_versions(id),
  poll_run_id bigint references public.poll_runs(id),
  era text not null check (era in ('legacy', 'era2')),
  check (not_before is null or not_before <= occurred_at)
);
create index alert_events_alert_idx on public.alert_events (alert_id, occurred_at);
create index alert_events_occurred_idx on public.alert_events (occurred_at desc);

-- 5. Security: only the service role (server) touches these tables. --------
alter table public.poll_runs enable row level security;
alter table public.alerts enable row level security;
alter table public.alert_versions enable row level security;
alter table public.alert_events enable row level security;

-- 6. State the poller reads before diffing. --------------------------------
create view public.alert_poll_state with (security_invoker = true) as
select a.id as alert_id, p.park_code, a.nps_alert_id, a.is_current, a.missed_at, v.content_hash
from public.alerts a
join public.parks p on p.id = a.park_id
join public.alert_versions v on v.id = a.current_version_id;

-- 7. Legacy-shaped view for the existing pages. ----------------------------
-- One row per version. is_active is true only for the current version of a
-- current alert. last_updated_by_nps is the NPS date at midnight UTC, as before.
create view public.alerts_compat with (security_invoker = true) as
select v.id,
       a.park_id,
       a.nps_alert_id,
       v.title,
       v.description,
       v.category,
       v.url,
       v.nps_last_indexed_date::timestamp as last_updated_by_nps,
       (a.is_current and a.current_version_id = v.id) as is_active,
       v.first_seen_at as fetched_at,
       a.removed_at,
       p.park_code,
       p.name as park_name,
       p.designation as park_designation
from public.alert_versions v
join public.alerts a on a.id = v.alert_id
join public.parks p on p.id = a.park_id;

-- 8. Apply one poll. -------------------------------------------------------
-- p_diff is the JSON produced by diffSnapshot() in lib/diff-snapshot.ts.
-- p_base_run_id is the latest successful run the diff was computed against;
-- if another poll finished since, this one is stale and is rejected.
create or replace function public.apply_poll(
  p_run_id bigint,
  p_base_run_id bigint,
  p_diff jsonb,
  p_parks jsonb default '[]'::jsonb,
  p_nps_total int default null
) returns jsonb
language plpgsql
set search_path = public
as $$
declare
  v_now timestamptz;
  v_not_before timestamptz;
  v_latest bigint;
  v_counts jsonb;
  r record;
  v_alert uuid;
  v_version uuid;
  v_seq int;
begin
  if not pg_try_advisory_xact_lock(hashtext('landlog.apply_poll')) then
    raise exception 'another poll is being applied';
  end if;

  select started_at into v_now from poll_runs where id = p_run_id and status = 'running' for update;
  if v_now is null then
    raise exception 'poll run % is not running', p_run_id;
  end if;

  select id, started_at into v_latest, v_not_before
  from poll_runs where status = 'ok' order by started_at desc, id desc limit 1;
  if v_latest is distinct from p_base_run_id then
    raise exception 'stale diff: based on run %, latest ok run is %', p_base_run_id, v_latest;
  end if;
  if v_not_before is not null and v_not_before >= v_now then
    raise exception 'run % started before the latest ok run', p_run_id;
  end if;

  -- Parks seen for the first time (seeded parks are left as they are).
  insert into parks (park_code, name, designation)
  select x->>'park_code', coalesce(x->>'name', x->>'park_code'), x->>'designation'
  from jsonb_array_elements(p_parks) x
  on conflict (park_code) do nothing;

  -- Appeared: new alert, version 1, event.
  for r in select x from jsonb_array_elements(p_diff->'appeared') x loop
    insert into alerts (park_id, nps_alert_id, first_seen_at, last_seen_at, era, version_count)
    select p.id, r.x->>'nps_alert_id', v_now, v_now, 'era2', 1
    from parks p where p.park_code = r.x->>'park_code'
    returning id into v_alert;
    if v_alert is null then
      raise exception 'unknown park %', r.x->>'park_code';
    end if;
    insert into alert_versions (alert_id, seq, content_hash, title, description, category, url,
                                nps_last_indexed_date, first_seen_at, last_seen_at, raw, era)
    values (v_alert, 1, r.x->'version'->>'content_hash', r.x->'version'->>'title',
            r.x->'version'->>'description', r.x->'version'->>'category', r.x->'version'->>'url',
            (r.x->'version'->>'nps_date')::date, v_now, v_now, r.x->'version'->'raw', 'era2')
    returning id into v_version;
    update alerts set current_version_id = v_version where id = v_alert;
    insert into alert_events (alert_id, type, occurred_at, not_before, version_id, poll_run_id, era)
    values (v_alert, 'appeared', v_now, v_not_before, v_version, p_run_id, 'era2');
  end loop;

  -- Edited, and reappeared with new wording: next version + event.
  for r in
    select x->>'alert_id' as alert_id, x->'version' as ver, 'edited' as kind
      from jsonb_array_elements(p_diff->'edited') x
    union all
    select x->>'alert_id', x->'version', 'reappeared'
      from jsonb_array_elements(p_diff->'reappeared') x
  loop
    v_version := null;
    if r.ver is not null and r.ver <> 'null'::jsonb then
      select coalesce(max(seq), 0) + 1 into v_seq from alert_versions where alert_id = r.alert_id::uuid;
      insert into alert_versions (alert_id, seq, content_hash, title, description, category, url,
                                  nps_last_indexed_date, first_seen_at, last_seen_at, raw, era)
      values (r.alert_id::uuid, v_seq, r.ver->>'content_hash', r.ver->>'title', r.ver->>'description',
              r.ver->>'category', r.ver->>'url', (r.ver->>'nps_date')::date, v_now, v_now, r.ver->'raw', 'era2')
      returning id into v_version;
      update alerts set current_version_id = v_version, version_count = version_count + 1
      where id = r.alert_id::uuid;
    else
      select current_version_id into v_version from alerts where id = r.alert_id::uuid;
      update alert_versions set last_seen_at = v_now where id = v_version;
    end if;

    if r.kind = 'reappeared' then
      insert into alert_events (alert_id, type, occurred_at, not_before, version_id, poll_run_id, era)
      select id, 'reappeared', v_now, greatest(removed_at, v_not_before), v_version, p_run_id, 'era2'
      from alerts where id = r.alert_id::uuid;
    else
      insert into alert_events (alert_id, type, occurred_at, not_before, version_id, poll_run_id, era)
      values (r.alert_id::uuid, 'edited', v_now, v_not_before, v_version, p_run_id, 'era2');
    end if;

    update alerts
    set is_current = true, removed_at = null, missed_at = null, last_seen_at = v_now
    where id = r.alert_id::uuid;
  end loop;

  -- Seen unchanged: move last_seen, keep the latest NPS date on the version.
  with s as (
    select (x->>'alert_id')::uuid as alert_id, (x->>'nps_date')::date as nps_date
    from jsonb_array_elements(p_diff->'seen') x
  ), a as (
    update alerts set last_seen_at = v_now, missed_at = null
    from s where alerts.id = s.alert_id
    returning alerts.current_version_id, s.nps_date
  )
  update alert_versions v
  set last_seen_at = v_now,
      nps_last_indexed_date = greatest(v.nps_last_indexed_date, a.nps_date)
  from a where v.id = a.current_version_id;

  -- First miss: removal pending.
  update alerts set missed_at = v_now
  where id in (select (jsonb_array_elements_text(p_diff->'missed'))::uuid)
    and is_current and missed_at is null;

  -- Second miss: removed. The removal happened after the last sighting and
  -- no later than the first poll that missed it.
  with gone as (
    update alerts
    set is_current = false, removed_at = missed_at, missed_at = null
    where id in (select (jsonb_array_elements_text(p_diff->'removed'))::uuid)
      and is_current and missed_at is not null
    returning id, removed_at, last_seen_at, current_version_id
  )
  insert into alert_events (alert_id, type, occurred_at, not_before, version_id, poll_run_id, era)
  select id, 'removed', removed_at, last_seen_at, current_version_id, p_run_id, 'era2' from gone;

  v_counts := jsonb_build_object(
    'appeared', jsonb_array_length(p_diff->'appeared'),
    'edited', jsonb_array_length(p_diff->'edited'),
    'reappeared', jsonb_array_length(p_diff->'reappeared'),
    'removed', jsonb_array_length(p_diff->'removed'),
    'missed', jsonb_array_length(p_diff->'missed'),
    'seen', jsonb_array_length(p_diff->'seen')
  );

  update poll_runs set
    status = 'ok',
    finished_at = clock_timestamp(),
    nps_total = p_nps_total,
    fetched = (v_counts->>'appeared')::int + (v_counts->>'edited')::int
            + (v_counts->>'reappeared')::int + (v_counts->>'seen')::int,
    appeared = (v_counts->>'appeared')::int,
    edited = (v_counts->>'edited')::int,
    removed = (v_counts->>'removed')::int,
    reappeared = (v_counts->>'reappeared')::int,
    removals_skipped = coalesce((p_diff->>'removals_skipped')::boolean, false)
  where id = p_run_id;

  return v_counts;
end;
$$;

revoke all on function public.apply_poll(bigint, bigint, jsonb, jsonb, int) from public, anon, authenticated;
grant execute on function public.apply_poll(bigint, bigint, jsonb, jsonb, int) to service_role;

commit;
