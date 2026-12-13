-- Approximation of the production schema before the era 2 migration (from
-- README.md), used only to test migrations against a local Postgres.
create extension if not exists pgcrypto;
do $$ begin
  create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;
exception when duplicate_object then null; end $$;

create table parks (
  id uuid primary key default gen_random_uuid(),
  park_code text unique not null,
  name text not null,
  designation text,
  created_at timestamp default now()
);

create table alerts (
  id uuid primary key default gen_random_uuid(),
  park_id uuid references parks(id),
  nps_alert_id text not null,
  title text not null,
  description text,
  category text,
  url text,
  last_updated_by_nps timestamp,
  is_active boolean default true,
  fetched_at timestamp default now(),
  unique (park_id, nps_alert_id, last_updated_by_nps)
);
