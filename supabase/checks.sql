-- Data invariants (plan 2, "Checks"). Each query must return zero rows.
-- Run after the backfill and nightly from then on.

-- Consecutive versions of an alert never share a hash
select alert_id, seq from (
  select alert_id, seq, content_hash,
         lag(content_hash) over (partition by alert_id order by seq) as prev
  from alert_versions
) v where content_hash = prev;

-- Every event window is ordered
select id from alert_events where not_before > occurred_at;

-- Every current alert was seen by the latest successful poll or the one before
select a.id from alerts a
where a.is_current
  and a.last_seen_at < (
    select started_at from poll_runs
    where status = 'ok' and era = 'era2' order by started_at desc offset 1 limit 1
  );

-- Every alert has at least one version and an appeared event
select a.id from alerts a
where not exists (select 1 from alert_versions v where v.alert_id = a.id)
   or not exists (select 1 from alert_events e where e.alert_id = a.id and e.type = 'appeared');

-- current_version_id points at the alert's highest seq, and version_count matches
select a.id from alerts a
join lateral (select max(seq) as max_seq, count(*) as n from alert_versions v where v.alert_id = a.id) s on true
left join alert_versions cv on cv.id = a.current_version_id
where cv.alert_id is distinct from a.id or cv.seq <> s.max_seq or a.version_count <> s.n;

-- Version seqs are contiguous from 1
select alert_id from alert_versions group by alert_id having max(seq) <> count(*) or min(seq) <> 1;

-- Removed alerts have a removal time; current ones do not
select id from alerts where (is_current and removed_at is not null) or (not is_current and removed_at is null);
