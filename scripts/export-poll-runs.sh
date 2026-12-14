#!/usr/bin/env bash
# Export every run of the poll workflow to data/github-poll-runs.csv.
# GitHub ages out old runs, and this is the only record of when era 1 polls
# happened, so existing rows in the output are kept. The list API returns at most 1,000 results per query, so we query
# one week at a time. Needs the gh CLI, authenticated with read access.
set -euo pipefail

REPO="${REPO:-galustee/npsalerthistory}"
WORKFLOW="${WORKFLOW:-poll-alerts.yml}"
FROM="${FROM:-2026-01-01}"
TO="${TO:-$(date -u -d tomorrow +%F)}"
OUT="${OUT:-data/github-poll-runs.csv}"

tmp="$(mktemp)"
d="$FROM"
while [[ "$d" < "$TO" ]]; do
  next="$(date -u -d "$d + 7 days" +%F)"
  page=1
  while :; do
    n=$(gh api "repos/$REPO/actions/workflows/$WORKFLOW/runs?per_page=100&page=$page&created=$d..$(date -u -d "$next - 1 day" +%F)" \
      --jq '.workflow_runs[] | [.id, .run_number, .event, .status, (.conclusion // ""), .created_at, .run_started_at, .updated_at, .run_attempt] | @csv' \
      | tee -a "$tmp" | wc -l)
    [[ "$n" -lt 100 ]] && break
    page=$((page + 1))
  done
  d="$next"
done

# Keep runs GitHub has since aged out: merge with the existing file, one row per run_id.
[[ -f "$OUT" ]] && tail -n +2 "$OUT" >> "$tmp"
{
  echo 'run_id,run_number,event,status,conclusion,created_at,run_started_at,updated_at,run_attempt'
  tr -d '"\r' < "$tmp" | sort -t, -k1,1 -u | sort -t, -k6,6
} > "$OUT.new"
mv "$OUT.new" "$OUT"
rm -f "$tmp"
echo "Wrote $(($(wc -l < "$OUT") - 1)) runs to $OUT"
