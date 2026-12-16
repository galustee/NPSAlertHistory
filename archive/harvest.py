"""Harvest archived nps-alerts-{park}.json files from the Wayback Machine.

Fewer, bigger requests: one paged CDX listing per park (every capture of the
alerts file, all ?dt= variants), then one download per distinct version
(digest), never one per capture. Every stage is resumable: finished parks and
downloaded versions are skipped on the next run.

Stages (run all by default, or name some):
  list   archive/harvest-out/cdx/{park}.jsonl        every capture row
  fetch  archive/harvest-out/raw/{park}/{digest}.json.gz  one per distinct version
  build  archive/harvest-out/dataset/                 captures, versions, alert intervals

Output is a dataset of its own (source = wayback_alerts_json). It never writes
to the database and is kept apart from Landlog's polled data.

Run from the repo root:
  python -I archive/harvest.py [stage ...] [--parks yose,yell]
"""
import argparse
import gzip
import hashlib
import json
import os
import re
import sys
import urllib.parse

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from fetch import get  # noqa: E402

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, 'harvest-out')
CDX = 'https://web.archive.org/cdx/search/cdx'
SOURCE = 'wayback_alerts_json'
SKIP_CODES = {'', 'es-es/cham'}
PAGE_ROWS = 50000
# An alert counts as gone only after this many successive captures without it.
ABSENT_TO_END = 2
FETCH_TRIES = 3


def park_codes(arg):
    if arg:
        return [c.strip() for c in arg.split(',') if c.strip()]
    with open(os.path.join(HERE, '..', 'park-names-mapping.json'), encoding='utf-8') as f:
        return sorted(c for c in json.load(f) if c not in SKIP_CODES)


def write_atomic(path, data: bytes):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    tmp = path + '.tmp'
    with open(tmp, 'wb') as f:
        f.write(data)
    os.replace(tmp, path)


def dead_letter(stage, park, info):
    os.makedirs(OUT, exist_ok=True)
    with open(os.path.join(OUT, 'dead-letter.jsonl'), 'a', encoding='utf-8') as f:
        f.write(json.dumps({'stage': stage, 'park': park, **info}) + '\n')


# ---------- list ----------

def list_park(code):
    path = os.path.join(OUT, 'cdx', f'{code}.jsonl')
    if os.path.exists(path):
        return
    rows, resume = [], None
    while True:
        params = {'url': f'nps.gov/{code}/nps-alerts-{code}.json', 'matchType': 'prefix',
                  'fl': 'timestamp,original,digest,statuscode,mimetype,length',
                  'output': 'json', 'limit': PAGE_ROWS, 'showResumeKey': 'true'}
        if resume:
            params['resumeKey'] = resume
        status, body = get(CDX + '?' + urllib.parse.urlencode(params), timeout=600)
        if status != 200:
            dead_letter('list', code, {'status': status, 'body': body[:300].decode('utf-8', 'replace')})
            return
        page = json.loads(body) if body.strip() else []
        resume = None
        if len(page) >= 2 and page[-2] == []:  # [..., [], [resumeKey]]
            resume = page[-1][0]
            page = page[:-2]
        if page:
            head, *data = page
            rows += [dict(zip(head, r)) for r in data]
        if not resume:
            break
    write_atomic(path, ''.join(json.dumps(r) + '\n' for r in rows).encode())
    print(f'list {code}: {len(rows)} captures', flush=True)


def read_cdx(code):
    path = os.path.join(OUT, 'cdx', f'{code}.jsonl')
    if not os.path.exists(path):
        return None
    with open(path, encoding='utf-8') as f:
        return [json.loads(l) for l in f if l.strip()]


# ---------- fetch ----------

def safe(digest):
    return ''.join(ch for ch in digest if ch.isalnum())


def fetch_park(code):
    rows = read_cdx(code)
    if not rows:
        return
    # Up to FETCH_TRIES copies per version: one copy can 404 while another
    # copy of the same content loads.
    copies = {}
    for r in rows:
        if r['statuscode'] == '200':
            lst = copies.setdefault(r['digest'], [])
            if len(lst) < FETCH_TRIES:
                lst.append(r)
    for digest, cands in copies.items():
        path = os.path.join(OUT, 'raw', code, safe(digest) + '.json.gz')
        if os.path.exists(path):
            continue
        tried = []
        for r in cands:
            url = f"https://web.archive.org/web/{r['timestamp']}id_/{r['original']}"
            status, body = get(url, timeout=120)
            tried.append({'url': url, 'status': status})
            if status == 200:
                write_atomic(path, gzip.compress(body))
                break
        else:
            dead_letter('fetch', code, {'digest': digest, 'tried': tried})
    print(f'fetch {code}: {len(copies)} versions', flush=True)


# ---------- build ----------

def norm(s):
    return ' '.join(str(s or '').split()).lower()


FIELD_MAP = {  # output name -> candidate keys (case-insensitive, FIC_ prefix stripped)
    'nps_alert_id': ('unique_id', 'id', 'alertid'),
    'title': ('title',),
    'description': ('description', 'desc'),
    'category': ('category', 'type'),
    'url': ('linkurl', 'url', 'internal_link'),
    'start_date': ('start_date', 'startdate'),
    'end_date': ('end_date', 'enddate'),
}


def _alert_lists(obj, path=''):
    """Yield (path, list) for every list of dicts in a JSON value."""
    if isinstance(obj, list):
        if obj and all(isinstance(x, dict) for x in obj):
            yield path, obj
        for x in obj:
            yield from _alert_lists(x, path)
    elif isinstance(obj, dict):
        for k, v in obj.items():
            yield from _alert_lists(v, f'{path}.{k}'.lstrip('.'))


def _clean(v):
    s = str(v if v is not None else '')
    # The 2016-era files URL-encode their text ("Bandelier%20access").
    if ' ' not in s and re.search(r'%[0-9A-Fa-f]{2}', s):
        s = urllib.parse.unquote(s)
    return ' '.join(s.split())


def parse_alerts(raw: bytes):
    """Return a list of alert dicts, or None if the file is not alert JSON.

    2016-2021 files are {"CEDATA": [{"FIC_title", "FIC_description", ...}]},
    early 2016 adds CHOOSERDATA and URL-encodes text, and some 2018 copies are
    UTF-16 with a BOM. The largest list of dicts carrying a title or
    description is taken as the alerts; none means no alerts were in effect.
    """
    if raw[:2] in (b'\xfe\xff', b'\xff\xfe'):
        text = raw.decode('utf-16', 'replace').strip()
    else:
        text = raw.decode('utf-8-sig', 'replace').strip()
    if not text:
        return []
    try:
        data = json.loads(text)
    except ValueError:
        return None
    if not isinstance(data, (list, dict)):
        return None
    lists = [lst for _, lst in _alert_lists(data)
             if any('title' in k.lower() or 'description' in k.lower() for x in lst for k in x)]
    if not lists:
        return []
    out = []
    for x in max(lists, key=len):
        low = {re.sub(r'^fic_', '', k.lower()): v for k, v in x.items()}
        a = {name: next((_clean(low[k]) for k in keys if k in low and _clean(low[k])), None)
             for name, keys in FIELD_MAP.items()}
        a['raw'] = x
        out.append(a)
    return out


def alert_key(code, a):
    h = hashlib.sha1(f"{code}\x1f{norm(a['title'])}\x1f{norm(a['description'])}".encode()).hexdigest()
    return h[:16]


def iso(ts):
    return f'{ts[0:4]}-{ts[4:6]}-{ts[6:8]}T{ts[8:10]}:{ts[10:12]}:{ts[12:14]}Z'


def build_park(code, w):
    rows = read_cdx(code)
    if not rows:
        return
    # Each distinct version -> set of alert keys.
    versions = {}
    for r in rows:
        d = r['digest']
        if d in versions or r['statuscode'] != '200':
            continue
        path = os.path.join(OUT, 'raw', code, safe(d) + '.json.gz')
        if not os.path.exists(path):
            continue
        with gzip.open(path) as f:
            alerts = parse_alerts(f.read())
        if alerts is None:
            dead_letter('build', code, {'digest': d, 'reason': 'not alert JSON'})
            versions[d] = None
            continue
        versions[d] = {alert_key(code, a): a for a in alerts}
        w['versions'].write(json.dumps({'park_code': code, 'digest': d, 'alert_count': len(alerts),
                                        'alert_keys': sorted(versions[d])}) + '\n')
    # Usable captures: a 200, or a revisit ('-') of a version we have.
    caps = []
    for r in rows:
        v = versions.get(r['digest'])
        w['captures'].write(json.dumps({'park_code': code, 'capture_time': iso(r['timestamp']),
                                        'digest': r['digest'], 'statuscode': r['statuscode'],
                                        'url': r['original'], 'usable': v is not None,
                                        'source': SOURCE}) + '\n')
        # An empty file is not evidence an alert ended: big parks have bursts
        # of empty copies among full ones, which would split alerts apart.
        if v and r['statuscode'] in ('200', '-'):
            caps.append((r['timestamp'], r, v))
    caps.sort(key=lambda c: c[0])
    # Walk captures; an interval opens when a key appears and closes after
    # ABSENT_TO_END successive captures without it.
    open_ = {}   # key -> state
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
                emit(code, key, st, w, ended=True)
                del open_[key]
    for key, st in open_.items():
        emit(code, key, st, w, ended=False)


def emit(code, key, st, w, ended):
    a, s = st['alert'], st['sample']
    w['alerts'].write(json.dumps({
        'park_code': code,
        'alert_key': key,
        'nps_alert_id': a['nps_alert_id'],
        'category': a['category'],
        'title': a['title'],
        'description': a['description'],
        'alert_url': a['url'],
        # NPS's own start/end dates where the file has them (often blank).
        'nps_start_date': a.get('start_date'),
        'nps_end_date': a.get('end_date'),
        # The alert existed at every capture from first to last seen. It
        # started after not_seen_before and ended before not_seen_after.
        'not_seen_before': iso(st['before']) if st['before'] else None,
        'first_seen_in_archive': iso(st['first']),
        'last_seen_in_archive': iso(st['last']),
        'not_seen_after': iso(st['after']) if ended and st['after'] else None,
        'end_observed': ended,
        'snapshot_count': st['count'],
        'snapshot_times': [iso(t) for t in st['captures']],
        'source': SOURCE,
        'sample_snapshot_url': f"https://web.archive.org/web/{s['timestamp']}id_/{s['original']}",
        'raw': a['raw'],
    }) + '\n')


def build(codes):
    d = os.path.join(OUT, 'dataset')
    os.makedirs(d, exist_ok=True)
    names = ('alerts', 'captures', 'versions')
    w = {n: open(os.path.join(d, f'{n}.jsonl.tmp'), 'w', encoding='utf-8') for n in names}
    for code in codes:
        build_park(code, w)
    for n in names:
        w[n].close()
        os.replace(os.path.join(d, f'{n}.jsonl.tmp'), os.path.join(d, f'{n}.jsonl'))
    try:
        import pandas as pd
        for n in names:
            df = pd.read_json(os.path.join(d, f'{n}.jsonl'), lines=True)
            if 'raw' in df:
                df['raw'] = df['raw'].map(json.dumps)
            df.to_parquet(os.path.join(d, f'{n}.parquet'), index=False)
        print('wrote parquet', flush=True)
    except ImportError:
        print('pandas/pyarrow not installed; JSONL only', flush=True)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('stages', nargs='*', default=['list', 'fetch', 'build'])
    ap.add_argument('--parks')
    args = ap.parse_args()
    codes = park_codes(args.parks)
    for stage in ('list', 'fetch'):
        if stage in args.stages:
            for code in codes:
                try:
                    (list_park if stage == 'list' else fetch_park)(code)
                except Exception as e:  # keep going; rerun picks it up
                    dead_letter(stage, code, {'error': repr(e)})
    if 'build' in args.stages:
        build(codes)


if __name__ == '__main__':
    main()
