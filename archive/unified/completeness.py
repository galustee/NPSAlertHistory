"""Estimate how much of the real alert history the unified archive is missing.

Two independent estimates, per park and year:

1. Baseline: Landlog's own polling in 2026 sees (nearly) every alert. Its rate
   of new alerts per park per year is the yardstick: archive count / 2026 count.
   Assumes a park posts about as many alerts each year as it did in 2026.
2. Detection model: the archive only sees an alert if some capture of the feed
   falls inside the alert's lifetime. Using each park-year's real capture times
   and the lifetimes of alerts seen in well-covered park-years, simulate alerts
   with random start days and count the share some capture would have caught.
   observed / share = estimated true count. Needs no assumption about volume.

Bot posts (2024 on) announce new alerts directly, so the model treats a
park-year with bot posts separately (see bot_recall_2026).

  python -I archive/unified/completeness.py fetch --out <dir>      # polled 2026 alerts via the public API
  python -I archive/unified/completeness.py analyze --unified <unified-out> --polled <dir>/polled.json --out <dir>

Writes <dir>/completeness.json: aggregates only, no alert text.
"""
import argparse
import bisect
import collections
import datetime as dt
import gzip
import json
import os
import random
import re
import statistics
import sys
import time
import urllib.request

API = 'https://landlog.io/api/v1'
UA = 'LandlogArchiveCompleteness/0.1 (+https://landlog.io)'
# Alerts first seen before this were already up when polling began (censored).
POLL_CLEAN_FROM = '2026-01-10'
SIMS = 2000
SEED = 7


def get(url):
    for i in range(4):
        try:
            req = urllib.request.Request(url, headers={'User-Agent': UA})
            with urllib.request.urlopen(req, timeout=60) as r:
                return json.load(r)
        except Exception:
            time.sleep(2 * (i + 1))
    raise RuntimeError('failed ' + url)


def fetch(out):
    os.makedirs(out, exist_ok=True)
    parks = get(API + '/parks')
    parks = parks.get('parks', parks) if isinstance(parks, dict) else parks
    rows = []
    for i, p in enumerate(parks):
        d = get(f"{API}/parks/{p['park_code']}")
        for kind in ('current', 'past'):
            for a in d.get(kind) or []:
                cur = a.get('current') or {}
                rows.append({'park_code': p['park_code'], 'nps_alert_id': a.get('nps_alert_id'),
                             'first_seen_at': a.get('first_seen_at'), 'removed_at': a.get('removed_at'),
                             'category': cur.get('category') or a.get('category'),
                             'title': cur.get('title') or a.get('title')})
        time.sleep(0.5)
        if i % 50 == 0:
            print(f'{i}/{len(parks)} parks, {len(rows)} alerts', flush=True)
    meta = [{'park_code': p['park_code'], 'designation_group': p.get('designation_group'),
             'designation': p.get('designation')} for p in parks]
    with open(os.path.join(out, 'polled.json'), 'w', encoding='utf-8') as f:
        json.dump({'fetched_at': dt.datetime.now(dt.timezone.utc).isoformat(), 'parks': meta, 'alerts': rows}, f)
    print(f'wrote {len(rows)} alerts from {len(parks)} parks')


def read(path):
    with gzip.open(path, 'rt', encoding='utf-8') as f:
        for line in f:
            yield json.loads(line)


def ts(s):
    return dt.datetime.fromisoformat(s.replace('Z', '+00:00')).timestamp()


def days(a, b):
    return (ts(b) - ts(a)) / 86400


def pct(xs, q):
    if not xs:
        return None
    xs = sorted(xs)
    return round(xs[min(len(xs) - 1, int(q * len(xs)))], 2)


def norm(s):
    return ' '.join(str(s or '').split()).lower()


def analyze(unified, polled_path, out):
    polled = json.load(open(polled_path, encoding='utf-8'))
    group = {p['park_code']: p.get('designation_group') or 'Other' for p in polled['parks']}

    # --- baseline: new alerts per park in 2026 (annualised) ---
    clean = [a for a in polled['alerts'] if a['first_seen_at'] and a['first_seen_at'][:10] >= POLL_CLEAN_FROM
             and a['first_seen_at'][:4] == '2026']
    last = max(a['first_seen_at'] for a in polled['alerts'] if a['first_seen_at'])
    span = days(POLL_CLEAN_FROM + 'T00:00:00Z', last)
    scale = 365 / span
    base = collections.Counter(a['park_code'] for a in clean)
    base_month = collections.Counter(int(a['first_seen_at'][5:7]) for a in clean)

    # --- archive alerts ---
    alerts = list(read(os.path.join(unified, 'archive_alerts.jsonl.gz')))
    obs = collections.Counter()          # (park, year, evidence) -> new alerts
    obs_month = collections.defaultdict(collections.Counter)  # year -> month -> feed alerts
    start_w, end_w = collections.defaultdict(list), collections.defaultdict(list)
    lifetimes = []
    cov = {(c['park_code'], c['year']): c for c in read(os.path.join(unified, 'park_coverage.jsonl.gz'))}
    for a in alerts:
        y = int(a['first_seen_at'][:4])
        obs[(a['park_code'], y, a['evidence'])] += 1
        if a['evidence'] == 'feed':
            obs_month[y][int(a['first_seen_at'][5:7])] += 1
            if a['start_not_before']:
                start_w[y].append(days(a['start_not_before'], a['first_seen_at']))
            if a['end_observed']:
                end_w[y].append(days(a['last_seen_at'], a['removed_at']))
            # Lifetimes from alerts whose start and end are both known to 2 days,
            # in near-continuous park-years.
            c = cov.get((a['park_code'], y))
            if (c and c['near_continuous'] and a['start_not_before'] and a['end_observed']
                    and days(a['start_not_before'], a['first_seen_at']) <= 2
                    and days(a['last_seen_at'], a['removed_at']) <= 2):
                lifetimes.append(max(days(a['start_not_before'], a['removed_at']) - 0, 0.05))

    # --- detection model per park-year ---
    caps = collections.defaultdict(list)
    for c in read(os.path.join(unified, 'archive_captures.jsonl.gz')):
        if not c.get('feed_retired'):
            caps[(c['park_code'], int(c['captured_at'][:4]))].append(ts(c['captured_at']))
    if len(lifetimes) < 50:  # small test inputs: loosen to any alert bounded within 14 days
        lifetimes = [max(days(a['start_not_before'], a['removed_at']), 0.05) for a in alerts
                     if a['evidence'] == 'feed' and a['start_not_before'] and a['end_observed']
                     and days(a['start_not_before'], a['first_seen_at']) <= 14
                     and days(a['last_seen_at'], a['removed_at']) <= 14]
    rng = random.Random(SEED)
    life = [x * 86400 for x in lifetimes]
    sims = [(rng.random(), rng.choice(life)) for _ in range(SIMS)]
    pdet = {}
    for (park, y), t in caps.items():
        t.sort()
        y0 = dt.datetime(y, 1, 1, tzinfo=dt.timezone.utc).timestamp()
        y1 = dt.datetime(y + 1, 1, 1, tzinfo=dt.timezone.utc).timestamp()
        # Captures shortly after the year count too (an alert started in December).
        nxt = caps.get((park, y + 1), [])
        allt = t + sorted(nxt)[:50]
        hit = 0
        for u, d in sims:
            s = y0 + u * (y1 - y0)
            i = bisect.bisect_left(allt, s)
            if i < len(allt) and allt[i] <= s + d:
                hit += 1
        pdet[(park, y)] = hit / SIMS

    # --- aggregate per year ---
    years = sorted({y for (_, y) in caps} | {y for (_, y, _) in obs})
    parks_all = set(group) | {p for (p, _, _) in obs}
    per_year, per_group = [], collections.defaultdict(list)
    for y in years:
        if y < 2016:
            continue
        row = {'year': y, 'feed': 0, 'bot_only': 0, 'baseline': 0.0, 'model_est': 0.0,
               'parks_captured': 0, 'parks_near_continuous': 0,
               'well_parks': 0, 'well_feed': 0, 'well_model': 0.0, 'well_baseline': 0.0}
        g = collections.defaultdict(lambda: {'feed': 0, 'bot_only': 0, 'baseline': 0.0, 'model_est': 0.0})
        ps = []
        for p in parks_all:
            f, b = obs[(p, y, 'feed')], obs[(p, y, 'bot_only')]
            bl = base[p] * scale
            pd_ = pdet.get((p, y), 0.0)
            row['feed'] += f
            row['bot_only'] += b
            row['baseline'] += bl
            if (p, y) in caps:
                row['parks_captured'] += 1
                ps.append(pd_)
            if pd_ >= 0.5:
                # Well-watched park-years: does the archive see as many alerts as 2026 polling?
                row['well_parks'] += 1
                row['well_feed'] += f
                row['well_model'] += f / pd_
                row['well_baseline'] += bl
            if cov.get((p, y), {}).get('near_continuous'):
                row['parks_near_continuous'] += 1
            # Model estimate: feed alerts / detection share; where the share is
            # tiny the estimate is unstable, so fall back to the baseline there.
            est = f / pd_ if pd_ >= 0.05 else bl
            row['model_est'] += est
            gg = g[group.get(p, 'Other')]
            gg['feed'] += f
            gg['bot_only'] += b
            gg['baseline'] += bl
            gg['model_est'] += est
        row['mean_detection'] = round(statistics.mean(ps), 3) if ps else 0
        row['detection_hist'] = [sum(1 for x in ps if lo <= x < hi) for lo, hi in
                                 ((0, .1), (.1, .25), (.25, .5), (.5, .75), (.75, .9), (.9, 1.01))]
        row['start_window_days'] = {'median': pct(start_w[y], .5), 'p90': pct(start_w[y], .9), 'n': len(start_w[y])}
        row['end_window_days'] = {'median': pct(end_w[y], .5), 'p90': pct(end_w[y], .9), 'n': len(end_w[y])}
        row['feed_by_month'] = [obs_month[y][m] for m in range(1, 13)]
        for k in ('baseline', 'model_est', 'well_model', 'well_baseline'):
            row[k] = round(row[k], 1)
        per_year.append(row)
        for name, gg in g.items():
            per_group[name].append({'year': y, **{k: round(v, 1) for k, v in gg.items()}})

    # --- bots vs polling in 2026: how many polled alerts did a bot post? ---
    bot = list(read(os.path.join(unified, 'archive_bot_posts.jsonl.gz')))
    bot_month = collections.Counter(int(b['posted_at'][5:7]) for b in bot
                                    if b['posted_at'][:4] == '2026' and b['match'] != 'duplicate')
    bot_keys = collections.defaultdict(list)
    for b in bot:
        if b['posted_at'][:4] == '2026':
            bot_keys[(b['park_code'], norm(b['alert_title'])[:60])].append(b['posted_at'])
    poll_month = collections.Counter()
    poll_hit = collections.Counter()
    for a in clean:
        m = int(a['first_seen_at'][5:7])
        poll_month[m] += 1
        if (a['park_code'], norm(a['title'])[:60]) in bot_keys:
            poll_hit[m] += 1

    # --- park heat map: completeness vs baseline, top parks by 2026 volume ---
    top = [p for p, _ in base.most_common(40)]
    heat = {p: {str(y): {'obs': obs[(p, y, 'feed')] + obs[(p, y, 'bot_only')],
                         'det': round(pdet.get((p, y), 0), 2)} for y in range(2016, 2026)} for p in top}

    res = {
        'built_at': dt.datetime.now(dt.timezone.utc).isoformat(),
        'baseline': {'window_from': POLL_CLEAN_FROM, 'window_to': last, 'annualise': round(scale, 3),
                     'alerts_in_window': len(clean), 'parks_with_alerts': len(base),
                     'per_year_annualised': round(len(clean) * scale, 1),
                     'by_month': [base_month[m] for m in range(1, 13)],
                     'by_group': {k: round(sum(base[p] for p in base if group.get(p, 'Other') == k) * scale, 1)
                                  for k in sorted(set(group.values()))}},
        'lifetimes_days': {'n': len(lifetimes), 'median': pct(lifetimes, .5), 'p25': pct(lifetimes, .25),
                           'p75': pct(lifetimes, .75), 'p90': pct(lifetimes, .9)},
        'per_year': per_year,
        'per_group': dict(per_group),
        'bot_recall_2026': {'polled_new_by_month': [poll_month[m] for m in range(1, 13)],
                            'polled_with_bot_post_by_month': [poll_hit[m] for m in range(1, 13)],
                            'bot_posts_by_month': [bot_month[m] for m in range(1, 13)]},
        'top_parks_heat': heat,
        'top_parks_baseline': {p: round(base[p] * scale, 1) for p in top},
    }
    os.makedirs(out, exist_ok=True)
    with open(os.path.join(out, 'completeness.json'), 'w', encoding='utf-8') as f:
        json.dump(res, f, indent=1)
    print(json.dumps({'baseline': res['baseline'], 'lifetimes_days': res['lifetimes_days'],
                      'years': [{k: r[k] for k in ('year', 'feed', 'bot_only', 'baseline', 'model_est', 'mean_detection')}
                                for r in per_year]}, indent=1))


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('cmd', choices=['fetch', 'analyze'])
    ap.add_argument('--unified')
    ap.add_argument('--polled')
    ap.add_argument('--out', required=True)
    a = ap.parse_args()
    if a.cmd == 'fetch':
        fetch(a.out)
    else:
        analyze(a.unified, a.polled, a.out)


if __name__ == '__main__':
    sys.stdout.reconfigure(encoding='utf-8', errors='replace')
    main()
