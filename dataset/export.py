"""Export the era 2 tables as a public dataset (plan 2, phase D3).

    DATABASE_URL=... python dataset/export.py --out dist/dataset

Runs every check in supabase/checks.sql first and refuses to export if any
returns rows. Writes each table as CSV and Parquet, a coverage report, and
copies the dataset card and Kaggle metadata next to them. Internal UUIDs and
the raw NPS JSON are left out; the public keys are park_code and nps_alert_id.
"""
from __future__ import annotations

import argparse
import html
import os
import re
import shutil
import sys
from pathlib import Path

import pandas as pd
import psycopg

ROOT = Path(__file__).resolve().parent.parent

QUERIES = {
    "parks": """
        select park_code, name, designation, designation_group, states,
               latitude, longitude, timezone
        from parks order by park_code""",
    "alerts": """
        select p.park_code, a.nps_alert_id, a.first_seen_at, a.last_seen_at, a.removed_at,
               a.is_current, a.first_seen_censored, a.version_count, a.era
        from alerts a join parks p on p.id = a.park_id
        order by a.first_seen_at, p.park_code, a.nps_alert_id""",
    "alert_versions": """
        select p.park_code, a.nps_alert_id, v.seq, v.content_hash, v.title, v.description,
               v.category, v.url, v.nps_last_indexed_date as nps_date,
               v.first_seen_at, v.last_seen_at, v.era
        from alert_versions v join alerts a on a.id = v.alert_id join parks p on p.id = a.park_id
        order by p.park_code, a.nps_alert_id, v.seq""",
    "alert_events": """
        select p.park_code, a.nps_alert_id, e.type, e.not_before, e.occurred_at,
               v.seq as version_seq, e.era
        from alert_events e join alerts a on a.id = e.alert_id join parks p on p.id = a.park_id
        left join alert_versions v on v.id = e.version_id
        order by e.occurred_at, e.id""",
    "poll_runs": """
        select id as poll_run_id, started_at, finished_at, status, trigger, era, inferred,
               fetched, appeared, edited, removed, reappeared, removals_skipped
        from poll_runs order by started_at, id""",
}

TAG = re.compile(r"<[^>]+>")
BLOCK = re.compile(r"</?(p|br|div|li|ul|ol|h\d)[^>]*>", re.I)
SPACES = re.compile(r"[ \t ]+")


def plain_text(value: str | None) -> str | None:
    """NPS descriptions are sometimes HTML. Keep paragraph breaks, drop tags."""
    if value is None:
        return None
    text = BLOCK.sub("\n", value)
    text = html.unescape(TAG.sub("", text))
    text = SPACES.sub(" ", text)
    return re.sub(r"\n\s*\n+", "\n\n", "\n".join(s.strip() for s in text.split("\n"))).strip()


def load_checks() -> list[str]:
    sql = (ROOT / "supabase" / "checks.sql").read_text()
    return [s.strip() for s in re.split(r";\s*\n", sql) if re.search(r"\bselect\b", s, re.I)]


def coverage(runs: pd.DataFrame) -> str:
    ok = runs[runs.status == "ok"].copy()
    ok["started_at"] = pd.to_datetime(ok.started_at, utc=True)
    ok = ok.sort_values("started_at")
    if ok.empty:
        return "No successful polls.\n"
    ok["month"] = ok.started_at.dt.strftime("%Y-%m")
    ok["day"] = ok.started_at.dt.date
    per_day = ok.groupby(["month", "day"]).size().groupby("month").agg(["mean", "min", "max"])
    lines = ["## Coverage", "", "Successful polls per day, by month.", "",
             "| Month | Mean | Min | Max |", "| --- | --- | --- | --- |"]
    for month, r in per_day.iterrows():
        lines.append(f"| {month} | {r['mean']:.1f} | {int(r['min'])} | {int(r['max'])} |")
    gaps = ok.started_at.diff()
    big = ok.loc[gaps > pd.Timedelta(hours=6)]
    lines += ["", f"Gaps longer than 6 hours between successful polls: {len(big)}.", ""]
    if len(big):
        lines += ["| Gap ends | Length (hours) |", "| --- | --- |"]
        for ts, gap in zip(big.started_at, gaps[gaps > pd.Timedelta(hours=6)]):
            lines.append(f"| {ts:%Y-%m-%d %H:%M} UTC | {gap.total_seconds() / 3600:.1f} |")
    return "\n".join(lines) + "\n"


def export(conninfo: str, out: Path) -> dict[str, int]:
    out.mkdir(parents=True, exist_ok=True)
    counts: dict[str, int] = {}
    with psycopg.connect(conninfo) as conn:
        # One consistent snapshot for every table.
        conn.execute("set transaction isolation level repeatable read, read only")
        conn.execute("set local timezone = 'UTC'")
        for check in load_checks():
            rows = conn.execute(check).fetchall()
            if rows:
                raise SystemExit(f"Check failed ({len(rows)} rows), not exporting:\n{check}")
        frames = {}
        for name, sql in QUERIES.items():
            cur = conn.execute(sql)
            cols = [c.name for c in cur.description]
            frames[name] = pd.DataFrame(cur.fetchall(), columns=cols)

    frames["alert_versions"]["description"] = frames["alert_versions"]["description"].map(plain_text)
    for name, df in frames.items():
        for col in df.columns:
            if col.endswith("_at"):
                df[col] = pd.to_datetime(df[col], utc=True)
        df.to_csv(out / f"{name}.csv", index=False, date_format="%Y-%m-%dT%H:%M:%S.%fZ")
        df.to_parquet(out / f"{name}.parquet", index=False)
        counts[name] = len(df)

    card = (ROOT / "dataset" / "README.md").read_text()
    (out / "README.md").write_text(card.rstrip() + "\n\n" + coverage(frames["poll_runs"]))
    shutil.copy(ROOT / "dataset" / "dataset-metadata.json", out / "dataset-metadata.json")
    return counts


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--out", default="dist/dataset")
    args = parser.parse_args()
    url = os.environ.get("DATABASE_URL")
    if not url:
        sys.exit("Set DATABASE_URL")
    counts = export(url, Path(args.out))
    for name, n in counts.items():
        print(f"{name}: {n} rows")


if __name__ == "__main__":
    main()
