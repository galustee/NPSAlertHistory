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
    key = a['alert_id'] or 'h:' + hashlib.sha1(
        (_norm(a['title']).lower() + '\n' + _norm(a['description']).lower()).encode()).hexdigest()[:16]
    a['alert_key'] = key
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
    # Prefer the list that holds alert text (CEDATA), not the CHOOSERDATA index.
    path, lst = max(lists, key=lambda pl: len(pl[1]))
    schema = path + ':' + ','.join(sorted({k for x in lst for k in x})[:12])
    return 'ok', schema, [normalize_alert(x) for x in lst]


def content_hash(park, lang, alerts):
    canon = [park, lang] + sorted((a['alert_key'], a['title'] or '', a['description'] or '', a['category'] or '')
                   for a in alerts)
    return hashlib.sha256(json.dumps(canon).encode()).hexdigest()[:24]


# ---------------------------------------------------------------- build

def iso(ts):
    return dt.datetime.strptime(ts[:14], '%Y%m%d%H%M%S').replace(tzinfo=dt.timezone.utc)


def step_build():
    rows = load_cdx()
    raw_dir = os.path.join(OUT, 'raw')
    parsed = {}  # digest -> (status, schema, alerts, content_id)
    for name in os.listdir(raw_dir):
        if name.endswith('.json.gz'):
            with gzip.open(os.path.join(raw_dir, name)) as f:
                st, schema, alerts = parse_payload(f.read())
            parsed[name[:-8]] = (st, schema, alerts)

    ds = os.path.join(OUT, 'dataset')
    os.makedirs(ds, exist_ok=True)
    rows.sort(key=lambda r: (r['_park'], r['_lang'], r['timestamp']))
    captures = []
    for r in rows:
        t = iso(r['timestamp'])
        q = urllib.parse.parse_qs(urllib.parse.urlsplit(r['url']).query)
        dtv = q.get('dt', [None])[0]
        lag = None
        if dtv and dtv.isdigit():
            lag = round(t.timestamp() - int(dtv) / 1000)
        p = parsed.get(r.get('digest'))
        if p:
            p = (*p, content_hash(r['_park'], r['_lang'], p[2]) if p[0] == 'ok' else None)
        captures.append({
            'source': SOURCE, 'park_code': r['_park'], 'lang': r['_lang'],
            'captured_at': t.isoformat().replace('+00:00', 'Z'), 'archive_timestamp': r['timestamp'],
            'url': r['url'], 'status': r.get('status'), 'mime': r.get('mime'),
            'digest': r.get('digest'), 'length': int(r['length']) if r.get('length', '').isdigit() else None,
            'dt_param': dtv, 'dt_lag_seconds': lag,
            'collection': r.get('collection'),
            'replay_url': REPLAY.format(ts=r['timestamp'], url=r['url']),
            'parse_status': p[0] if p else ('not_fetched' if r.get('status') == '200' else 'no_content'),
            'content_id': p[3] if p else None,
            'alert_count': len(p[2]) if p and p[0] == 'ok' else None,
        })

    contents, alerts_out = {}, []
    for c in captures:
        cid = c['content_id']
        if not cid:
            continue
        if cid not in contents:
            st, schema, alerts = parsed[c['digest']]
            contents[cid] = {'source': SOURCE, 'content_id': cid, 'park_code': c['park_code'], 'lang': c['lang'],
                             'schema': schema, 'alert_count': len(alerts), 'first_seen': c['captured_at'],
                             'last_seen': c['captured_at'], 'captures': 0, 'digests': set()}
            for a in alerts:
                alerts_out.append({'source': SOURCE, 'content_id': cid, 'park_code': c['park_code'],
                                   'lang': c['lang'], **a})
        k = contents[cid]
        k['captures'] += 1
        k['last_seen'] = max(k['last_seen'], c['captured_at'])
        k['first_seen'] = min(k['first_seen'], c['captured_at'])
        k['digests'].add(c['digest'])

    # One row per (park, lang, alert_key, capture) where the alert was present:
    # the presence observations that interval building consumes later.
    by_content = collections.defaultdict(list)
    for a in alerts_out:
        by_content[a['content_id']].append(a)
    observations = []
    for c in captures:
        for a in by_content.get(c['content_id'], ()):
            observations.append({'source': SOURCE, 'park_code': c['park_code'], 'lang': c['lang'],
                                 'alert_key': a['alert_key'], 'captured_at': c['captured_at'],
                                 'content_id': c['content_id'], 'replay_url': c['replay_url']})

    def dump(name, items):
        with gzip.open(os.path.join(ds, name + '.jsonl.gz'), 'wt', encoding='utf-8') as f:
            for x in items:
                f.write(json.dumps(x, ensure_ascii=False, default=sorted) + '\n')

    dump('captures', captures)
    dump('contents', contents.values())
    dump('alerts', alerts_out)
    dump('alert_observations', observations)

    # Per park, language and year: capture days and gaps between capture days.
    cov = collections.defaultdict(set)
    good = collections.defaultdict(set)
    distinct = collections.defaultdict(set)
    for c in captures:
        key = (c['park_code'], c['lang'], c['captured_at'][:4])
        cov[key].add(c['captured_at'][:10])
        if c['content_id']:
            good[key].add(c['captured_at'][:10])
            distinct[key].add(c['content_id'])
    with open(os.path.join(ds, 'park_coverage.csv'), 'w', newline='', encoding='utf-8') as f:
        w = csv.writer(f)
        w.writerow(['source', 'park_code', 'lang', 'year', 'capture_rows', 'capture_days',
                    'parsed_days', 'distinct_contents', 'median_gap_days', 'max_gap_days'])
        rows_per = collections.Counter((c['park_code'], c['lang'], c['captured_at'][:4]) for c in captures)
        for key in sorted(cov):
            days = sorted(dt.date.fromisoformat(x) for x in good[key])
            gaps = [(b - a).days for a, b in zip(days, days[1:])]
            w.writerow([SOURCE, *key, rows_per[key], len(cov[key]), len(good[key]), len(distinct[key]),
                        statistics.median(gaps) if gaps else '', max(gaps) if gaps else ''])

    summary = {
        'source': SOURCE, 'built_at': dt.datetime.now(dt.timezone.utc).isoformat(timespec='seconds'),
        'capture_rows': len(captures),
        'capture_rows_by_status': dict(collections.Counter(c['status'] for c in captures)),
        'parse_status': dict(collections.Counter(c['parse_status'] for c in captures)),
        'parks_with_captures': len({c['park_code'] for c in captures}),
        'parks_by_lang': {l: len({c['park_code'] for c in captures if c['lang'] == l}) for l in ('en', 'es')},
        'rows_by_year': dict(sorted(collections.Counter(c['captured_at'][:4] for c in captures).items())),
        'first': min((c['captured_at'] for c in captures), default=None),
        'last': max((c['captured_at'] for c in captures), default=None),
        'distinct_digests': len({c['digest'] for c in captures if c['digest']}),
        'distinct_contents': len(contents), 'alert_rows': len(alerts_out),
        'distinct_alerts': len({(a['park_code'], a['alert_key']) for a in alerts_out}),
        'alerts_with_nps_id': sum(1 for a in alerts_out if not a['alert_key'].startswith('h:')),
        'schemas': dict(collections.Counter(k['schema'] for k in contents.values()).most_common(10)),
        'dt_lag_seconds_abs_le_60_pct': (lambda l: round(100 * sum(abs(x) <= 60 for x in l) / len(l), 1) if l else None)(
            [c['dt_lag_seconds'] for c in captures if c['dt_lag_seconds'] is not None]),
        'top_parks': collections.Counter(c['park_code'] for c in captures).most_common(15),
    }
    with open(os.path.join(ds, 'summary.json'), 'w') as f:
        json.dump(summary, f, indent=1)
    print(json.dumps(summary, indent=1))


def main():
    steps = {'cdx': step_cdx, 'fetch': step_fetch, 'build': step_build}
    for name in (sys.argv[1:] or list(steps)):
        steps[name]()


if __name__ == '__main__':
    main()
