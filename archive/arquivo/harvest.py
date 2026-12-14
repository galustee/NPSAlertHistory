"""Harvest Arquivo.pt copies of the per-park NPS alert feeds.

Feeds: www.nps.gov/{park}/nps-alerts-{park}.json and the Spanish
www.nps.gov/es/{park}/nps-alerts-es-{park}.json, including every ?dt=
cache-buster variant (prefix match).

Steps (each resumable; rerun skips finished work):
  cdx    one prefix CDX query per park and language -> out/cdx/{lang}-{park}.jsonl
  fetch  each distinct digest once via the raw id_ replay -> out/raw/{digest}.json.gz
  build  parse and write the dataset (captures, contents, alerts, park_coverage)

This is a separate dataset from Landlog's polled data: every row carries
source=arquivo_pt. Files only; nothing is written to any database.
Run from the repo root:  python -I archive/arquivo/harvest.py [cdx|fetch|build ...]
"""
import collections
import csv
import datetime as dt
import gzip
import hashlib
import json
import os
import re
import statistics
import sys
import urllib.parse

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.dirname(HERE))
from fetch import get  # noqa: E402

SOURCE = 'arquivo_pt'
CDX = 'https://arquivo.pt/wayback/cdx'
REPLAY = 'https://arquivo.pt/wayback/{ts}id_/{url}'
INTERVAL = 1.0  # seconds between requests to arquivo.pt
OUT = os.path.join(HERE, 'out')
ROOT = os.path.dirname(os.path.dirname(HERE))


def park_codes():
    with open(os.path.join(ROOT, 'park-names-mapping.json'), encoding='utf-8') as f:
        codes = {k.strip().lower() for k in json.load(f)}
    return sorted(c for c in codes if re.fullmatch(r'[a-z]{4}', c))


def feed_url(lang, code):
    return (f'www.nps.gov/{code}/nps-alerts-{code}.json' if lang == 'en'
            else f'www.nps.gov/es/{code}/nps-alerts-es-{code}.json')


# ---------------------------------------------------------------- cdx

def step_cdx():
    d = os.path.join(OUT, 'cdx')
    os.makedirs(d, exist_ok=True)
    codes = park_codes()
    total = 0
    for i, code in enumerate(codes):
        for lang in ('en', 'es'):
            path = os.path.join(d, f'{lang}-{code}.jsonl')
            if os.path.exists(path):
                continue
            q = urllib.parse.urlencode({'url': feed_url(lang, code), 'matchType': 'prefix',
                                        'output': 'json', 'limit': '100000'})
            status, body = get(f'{CDX}?{q}', interval=INTERVAL, timeout=120)
            if status not in (200, 404):
                print('cdx error', lang, code, status, flush=True)
                continue
            rows = []
            for line in body.decode('utf-8', 'replace').splitlines():
                if line.strip():
                    r = json.loads(line)
                    # Exact-feed rows only: drop fuzzy matches to other URLs.
                    if r.get('is_fuzzy') or 'nps-alerts' not in r.get('urlkey', ''):
                        continue
                    rows.append(r)
            with open(path + '.tmp', 'w', encoding='utf-8') as f:
                for r in rows:
                    f.write(json.dumps(r) + '\n')
            os.replace(path + '.tmp', path)
            total += len(rows)
            if rows:
                print(f'[{i + 1}/{len(codes)}] {lang}-{code}: {len(rows)}', flush=True)
    print('cdx done, new rows', total)


def load_cdx():
    rows = []
    d = os.path.join(OUT, 'cdx')
    for name in sorted(os.listdir(d)):
        if not name.endswith('.jsonl'):
            continue
        lang, code = name[:-6].split('-', 1)
        with open(os.path.join(d, name), encoding='utf-8') as f:
            for line in f:
                r = json.loads(line)
                r['_park'], r['_lang'] = code, lang
                rows.append(r)
    return rows


# ---------------------------------------------------------------- fetch

def step_fetch():
    d = os.path.join(OUT, 'raw')
    os.makedirs(d, exist_ok=True)
    first = {}
    for r in load_cdx():
        if r.get('status') == '200' and r.get('digest'):
            first.setdefault(r['digest'], r)
    todo = [r for dg, r in first.items() if not os.path.exists(os.path.join(d, dg + '.json.gz'))]
    print(f'{len(first)} distinct digests, {len(todo)} to fetch', flush=True)
    failed = {}
    for i, r in enumerate(todo):
        status, body = get(REPLAY.format(ts=r['timestamp'], url=r['url']), interval=INTERVAL, timeout=120)
        if status != 200:
            failed[r['digest']] = status
            continue
        with gzip.open(os.path.join(d, r['digest'] + '.json.gz.tmp'), 'wb') as f:
            f.write(body)
        os.replace(os.path.join(d, r['digest'] + '.json.gz.tmp'), os.path.join(d, r['digest'] + '.json.gz'))
        if (i + 1) % 50 == 0:
            print(f'fetched {i + 1}/{len(todo)}', flush=True)
    with open(os.path.join(OUT, 'fetch_failures.json'), 'w') as f:
        json.dump(failed, f, indent=1)
    print('fetch done, failures', len(failed))


# ---------------------------------------------------------------- parse

FIELD_MAP = {  # normalized name -> candidate keys (case-insensitive, prefix FIC_ stripped)
    'alert_id': ('unique_id', 'id', 'alertid'),
    'title': ('title',),
    'description': ('description', 'desc'),
    'category': ('category', 'type'),
    'link_url': ('linkurl', 'url'),
    'internal_link': ('internal_link',),
    'start_date': ('start_date', 'startdate'),
    'end_date': ('end_date', 'enddate'),
    'site_code': ('site_code', 'parkcode'),
    'region_code': ('region_code',),
}


def _alert_lists(obj):
    """Yield (path, list) for every list of dicts in a JSON value."""
    if isinstance(obj, list):
        if obj and all(isinstance(x, dict) for x in obj):
            yield '', obj
        for x in obj:
            yield from _alert_lists(x)
    elif isinstance(obj, dict):
        for k, v in obj.items():
            for p, lst in _alert_lists(v):
                yield (k + '.' + p).rstrip('.'), lst


def _norm(s):
    s = str(s or '')
    # The 2016-era chooser feed URL-encodes its text ("Bandelier%20access").
    if ' ' not in s and re.search(r'%[0-9A-Fa-f]{2}', s):
        s = urllib.parse.unquote(s)
    return ' '.join(s.split())


def normalize_alert(raw):
    low = {re.sub(r'^fic_', '', k.lower()): v for k, v in raw.items()}
    a = {}
    for name, keys in FIELD_MAP.items():
        a[name] = next((_norm(low[k]) for k in keys if k in low and _norm(low[k])), None)
    a['raw'] = raw
    return a


def parse_payload(body):
    """Returns (parse_status, schema, [normalized alerts])."""
    if body[:2] in (b'\xfe\xff', b'\xff\xfe'):  # some 2018 copies are UTF-16
        text = body.decode('utf-16', 'replace').strip()
    else:
        text = body.decode('utf-8-sig', 'replace').strip()
    if not text:
        return 'empty', None, []
    try:
        data = json.loads(text)
    except ValueError:
        return 'not_json', None, []
    # Only lists that carry alert text count; the 2016 CHOOSERDATA index alone
    # (with an empty CEDATA) means no alerts were in effect.
    lists = [pl for pl in _alert_lists(data)
             if any('title' in k.lower() or 'description' in k.lower() for x in pl[1] for k in x)]
    if not lists:
        return 'ok', 'no_alert_list', []
    path, lst = max(lists, key=lambda pl: len(pl[1]))
    schema = path + ':' + ','.join(sorted({k for x in lst for k in x})[:12])
    return 'ok', schema, [normalize_alert(x) for x in lst]


def alert_key(code, a):
    """Same key as the Wayback harvester (archive/harvest.py), so sources merge."""
    n = lambda s: ' '.join(str(s or '').split()).lower()  # noqa: E731
    return hashlib.sha1(f"{code}\x1f{n(a['title'])}\x1f{n(a['description'])}".encode()).hexdigest()[:16]


# ---------------------------------------------------------------- build
# Output follows the Wayback harvester's dataset (captures, versions, alerts
# with interval bounds), with the same column names and alert_key, plus a few
# extra columns and two extra files (alert_observations, park_coverage).

ABSENT_TO_END = 2  # same rule as the Wayback harvester


def iso(ts):
    return f'{ts[0:4]}-{ts[4:6]}-{ts[6:8]}T{ts[8:10]}:{ts[10:12]}:{ts[12:14]}Z'


def step_build():
    rows = load_cdx()
    raw_dir = os.path.join(OUT, 'raw')
    parsed = {}  # digest -> (parse_status, schema, alerts)
    for name in os.listdir(raw_dir):
        if name.endswith('.json.gz'):
            with gzip.open(os.path.join(raw_dir, name)) as f:
                parsed[name[:-8]] = parse_payload(f.read())

    ds = os.path.join(OUT, 'dataset')
    os.makedirs(ds, exist_ok=True)
    groups = collections.defaultdict(list)
    for r in rows:
        groups[(r['_park'], r['_lang'])].append(r)

    captures, versions, alerts_out, observations = [], [], [], []
    for (code, lang), grp in sorted(groups.items()):
        grp.sort(key=lambda r: r['timestamp'])
        vmap = {}  # digest -> {alert_key: alert} or None
        for r in grp:
            d = r.get('digest')
            if d in vmap or r.get('status') != '200':
                continue
            p = parsed.get(d)
            if not p or p[0] != 'ok':
                vmap[d] = None
                continue
            vmap[d] = {alert_key(code, a): a for a in p[2]}
            versions.append({'source': SOURCE, 'park_code': code, 'lang': lang, 'digest': d,
                             'alert_count': len(vmap[d]), 'alert_keys': sorted(vmap[d]), 'schema': p[1]})
        caps = []
        for r in grp:
            ts = r['timestamp']
            q = urllib.parse.parse_qs(urllib.parse.urlsplit(r['url']).query)
            dtv = q.get('dt', [None])[0]
            lag = None
            if dtv and dtv.isdigit():
                t = dt.datetime.strptime(ts[:14], '%Y%m%d%H%M%S').replace(tzinfo=dt.timezone.utc)
                lag = round(t.timestamp() - int(dtv) / 1000)
            v = vmap.get(r.get('digest')) if r.get('status') == '200' else None
            replay = REPLAY.format(ts=ts, url=r['url'])
            captures.append({'park_code': code, 'capture_time': iso(ts), 'digest': r.get('digest'),
                             'statuscode': r.get('status'), 'url': r['url'], 'usable': v is not None,
                             'source': SOURCE, 'lang': lang, 'mime': r.get('mime'),
                             'dt_param': dtv, 'dt_lag_seconds': lag, 'collection': r.get('collection'),
                             'replay_url': replay, 'alert_count': len(v) if v is not None else None})
            if v is not None:
                caps.append((ts, r, v))
                for key in v:
                    observations.append({'source': SOURCE, 'park_code': code, 'lang': lang, 'alert_key': key,
                                         'capture_time': iso(ts), 'replay_url': replay})
        # Intervals, walked exactly as the Wayback harvester does.
        open_ = {}
        for i, (ts, r, v) in enumerate(caps):
            for key, a in v.items():
                st = open_.get(key)
                if st is None:
                    open_[key] = {'alert': a, 'first': ts, 'last': ts, 'count': 1, 'absent': 0,
                                  'before': caps[i - 1][0] if i else None, 'after': None,
                                  'sample': r, 'captures': [ts]}
                else:
                    st.update(last=ts, absent=0, after=None)
                    st['count'] += 1
                    st['captures'].append(ts)
            for key in list(open_):
                if key in v:
                    continue
                st = open_[key]
                if st['absent'] == 0:
                    st['after'] = ts
                st['absent'] += 1
                if st['absent'] >= ABSENT_TO_END:
                    alerts_out.append(_interval(code, lang, key, st, ended=True))
                    del open_[key]
        for key, st in open_.items():
            alerts_out.append(_interval(code, lang, key, st, ended=False))

    def dump(name, items):
        path = os.path.join(ds, name + '.jsonl')
        with open(path + '.tmp', 'w', encoding='utf-8') as f:
            for x in items:
                f.write(json.dumps(x, ensure_ascii=False) + '\n')
        os.replace(path + '.tmp', path)

    for name, items in (('captures', captures), ('versions', versions), ('alerts', alerts_out),
                        ('alert_observations', observations)):
        dump(name, items)
    try:
        import pandas as pd
        for name in ('captures', 'versions', 'alerts', 'alert_observations'):
            df = pd.read_json(os.path.join(ds, f'{name}.jsonl'), lines=True, dtype=False)
            if 'raw' in df:
                df['raw'] = df['raw'].map(json.dumps)
            df.to_parquet(os.path.join(ds, f'{name}.parquet'), index=False)
        print('wrote parquet', flush=True)
    except ImportError:
        print('pandas/pyarrow not installed; JSONL only', flush=True)

    # Per park, language and year: capture days and gaps between usable capture days.
    cov, good = collections.defaultdict(set), collections.defaultdict(set)
    vers = collections.defaultdict(set)
    rows_per = collections.Counter()
    for c in captures:
        key = (c['park_code'], c['lang'], c['capture_time'][:4])
        rows_per[key] += 1
        cov[key].add(c['capture_time'][:10])
        if c['usable']:
            good[key].add(c['capture_time'][:10])
            vers[key].add(c['digest'])
    with open(os.path.join(ds, 'park_coverage.csv'), 'w', newline='', encoding='utf-8') as f:
        w = csv.writer(f)
        w.writerow(['source', 'park_code', 'lang', 'year', 'capture_rows', 'capture_days',
                    'usable_days', 'distinct_versions', 'median_gap_days', 'max_gap_days'])
        for key in sorted(cov):
            days = sorted(dt.date.fromisoformat(x) for x in good[key])
            gaps = [(b - a).days for a, b in zip(days, days[1:])]
            w.writerow([SOURCE, *key, rows_per[key], len(cov[key]), len(good[key]), len(vers[key]),
                        statistics.median(gaps) if gaps else '', max(gaps) if gaps else ''])

    lags = [c['dt_lag_seconds'] for c in captures if c['dt_lag_seconds'] is not None]
    summary = {
        'source': SOURCE, 'built_at': dt.datetime.now(dt.timezone.utc).isoformat(timespec='seconds'),
        'capture_rows': len(captures),
        'capture_rows_by_status': dict(collections.Counter(c['statuscode'] for c in captures)),
        'usable_captures': sum(c['usable'] for c in captures),
        'parks_with_captures': len({c['park_code'] for c in captures}),
        'parks_by_lang': {l: len({c['park_code'] for c in captures if c['lang'] == l}) for l in ('en', 'es')},
        'rows_by_year': dict(sorted(collections.Counter(c['capture_time'][:4] for c in captures).items())),
        'first': min((c['capture_time'] for c in captures), default=None),
        'last': max((c['capture_time'] for c in captures), default=None),
        'distinct_versions': len(versions),
        'empty_versions': sum(1 for v in versions if not v['alert_count']),
        'alert_intervals': len(alerts_out),
        'distinct_alert_keys': len({(a['park_code'], a['alert_key']) for a in alerts_out}),
        'intervals_with_end_observed': sum(a['end_observed'] for a in alerts_out),
        'intervals_with_start_bound': sum(1 for a in alerts_out if a['not_seen_before']),
        'schemas': dict(collections.Counter(v['schema'] for v in versions).most_common(10)),
        'dt_lag_within_60s_pct': round(100 * sum(abs(x) <= 60 for x in lags) / len(lags), 1) if lags else None,
        'top_parks': collections.Counter(c['park_code'] for c in captures).most_common(15),
    }
    with open(os.path.join(ds, 'summary.json'), 'w') as f:
        json.dump(summary, f, indent=1)
    print(json.dumps(summary, indent=1))


def _interval(code, lang, key, st, ended):
    a, s = st['alert'], st['sample']
    return {
        'park_code': code,
        'alert_key': key,
        'nps_alert_id': a['alert_id'],
        'category': a['category'],
        'title': a['title'],
        'description': a['description'],
        'alert_url': a['link_url'] or a['internal_link'],
        'not_seen_before': iso(st['before']) if st['before'] else None,
        'first_seen_in_archive': iso(st['first']),
        'last_seen_in_archive': iso(st['last']),
        'not_seen_after': iso(st['after']) if ended and st['after'] else None,
        'end_observed': ended,
        'snapshot_count': st['count'],
        'snapshot_times': [iso(t) for t in st['captures']],
        'source': SOURCE,
        'sample_snapshot_url': REPLAY.format(ts=s['timestamp'], url=s['url']),
        'lang': lang,
        'nps_start_date': a['start_date'],
        'nps_end_date': a['end_date'],
        'region_code': a['region_code'],
        'raw': a['raw'],
    }


def main():
    steps = {'cdx': step_cdx, 'fetch': step_fetch, 'build': step_build}
    for name in (sys.argv[1:] or list(steps)):
        steps[name]()


if __name__ == '__main__':
    main()
