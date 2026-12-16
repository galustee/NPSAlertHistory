"""Harvest archived NPS park alert feeds from the End of Term (EOT) web archive.

The EOT archive (CC0, https://eotarchive.org) publishes its WARCs and CDXJ
indexes in the public S3 bucket `eotarchive`. This script needs no credentials
and no Wayback access:

  1. index  - reads each crawl's ZipNum cluster.summary, fetches only the index
              blocks for gov,nps)/ and keeps captures of the alert feed
              nps.gov/{park}/nps-alerts-{park}.json (and the /es/ variant)
              plus planyourvisit/conditions.htm pages.
  2. fetch  - byte-range reads each 200 capture's WARC record and stores the
              raw payload (gzip) under eot-out/raw/, keyed by payload digest.
  3. parse  - turns the alert feeds into JSONL files (schema in
              archive/EOT_DATASET.md). Every row carries source=end_of_term.

Output goes to archive/eot-out/ (git-ignored). It is a separate dataset from
the polled data and is never written to the database.

Run from the repo root:  python -I archive/eot_harvest.py [index|fetch|parse ...]
"""
import collections
import concurrent.futures as cf
import gzip
import hashlib
import json
import os
import re
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
import zlib

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from analyze import analyze  # noqa: E402

SOURCE = 'end_of_term'
BUCKET = 'https://eotarchive.s3.amazonaws.com/'
CRAWLS = ['EOT-2016', 'EOT-2020', 'EOT-2024']  # the feed did not exist before 2015
USER_AGENT = 'LandlogArchiveBackfill/0.1 (+https://landlog.io)'
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'eot-out')
WORKERS = 8

FEED_RE = re.compile(r'^gov,nps\)/(?:(es)/)?([a-z0-9-]+)/nps-alerts-(?:es-)?([a-z0-9-]+)\.json')
COND_RE = re.compile(r'^gov,nps\)/(?:(es)/)?([a-z0-9-]+)/planyourvisit/conditions\.htm')


def _get(url, headers=None, retries=5):
    h = {'User-Agent': USER_AGENT}
    h.update(headers or {})
    delay = 2
    for attempt in range(retries + 1):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers=h), timeout=120) as r:
                return r.read()
        except (urllib.error.URLError, TimeoutError, ConnectionError) as e:
            code = getattr(e, 'code', None)
            if attempt == retries or (code and code not in (429, 500, 502, 503, 504)):
                raise
            time.sleep(delay)
            delay *= 2


def _range(key, offset, length):
    return _get(BUCKET + key, {'Range': f'bytes={offset}-{offset + length - 1}'})


def _write_jsonl(name, rows):
    path = os.path.join(OUT, name)
    with gzip.open(path, 'wt', encoding='utf-8') as f:
        for r in rows:
            f.write(json.dumps(r, ensure_ascii=False, sort_keys=True) + '\n')
    return path


def _read_jsonl(name):
    with gzip.open(os.path.join(OUT, name), 'rt', encoding='utf-8') as f:
        return [json.loads(l) for l in f]


# ---------------------------------------------------------------- 1. index

def _summary_blocks(crawl):
    """Index blocks of one crawl that can hold gov,nps)/ keys."""
    key = f'eot-index/collections/{crawl}/indexes/cluster.summary'
    blocks, prev = [], None
    for line in _get(BUCKET + key).decode('utf-8', 'replace').splitlines():
        first, fname, off, ln = line.split('\t')[:4]
        if 'gov,nps)' <= first < 'gov,nps*':
            if not blocks and prev:  # the block before the first match can start the range
                blocks.append(prev)
            blocks.append((fname, int(off), int(ln)))
        elif blocks:
            break
        prev = (fname, int(off), int(ln))
    return [(f'eot-index/collections/{crawl}/indexes/{f}', o, n) for f, o, n in blocks]


def _scan_block(block):
    text = zlib.decompress(_range(*block), 31).decode('utf-8', 'replace')
    out = []
    for line in text.splitlines():
        surt, ts, meta = line.split(' ', 2)
        m = FEED_RE.match(surt) or COND_RE.match(surt)
        if not m:
            continue
        rec = json.loads(meta)
        kind = 'alerts_feed' if 'nps-alerts' in surt else 'conditions_page'
        out.append({
            'source': SOURCE, 'kind': kind, 'urlkey': surt, 'timestamp': ts,
            'park_code': m.group(2), 'lang': m.group(1) or 'en',
            'url': rec.get('url'), 'status': rec.get('status'), 'mime': rec.get('mime'),
            'digest': rec.get('digest'), 'warc_filename': rec.get('filename'),
            'warc_offset': int(rec['offset']), 'warc_length': int(rec['length']),
        })
    return out


def step_index():
    rows = []
    for crawl in CRAWLS:
        blocks = _summary_blocks(crawl)
        with cf.ThreadPoolExecutor(WORKERS) as ex:
            for found in ex.map(_scan_block, blocks):
                for r in found:
                    r['crawl'] = crawl
                    rows.append(r)
        print(crawl, len(blocks), 'index blocks', flush=True)
    rows.sort(key=lambda r: (r['kind'], r['park_code'], r['timestamp']))
    _write_jsonl('captures_index.jsonl.gz', rows)
    c = collections.Counter((r['crawl'], r['kind'], r['status']) for r in rows)
    for k, n in sorted(c.items()):
        print(*k, n)


# ---------------------------------------------------------------- 2. fetch

def _raw_path(rec):
    d = (rec['digest'] or '').replace('sha1:', '') or f"{rec['timestamp']}-{rec['park_code']}"
    return os.path.join(OUT, 'raw', rec['kind'], d + '.warc.gz')


def _fetch_one(rec):
    path = _raw_path(rec)
    if os.path.exists(path):
        return 'cached'
    os.makedirs(os.path.dirname(path), exist_ok=True)
    blob = _range(rec['warc_filename'], rec['warc_offset'], rec['warc_length'])
    zlib.decompress(blob, 31)  # verify before saving
    with open(path + '.part', 'wb') as f:
        f.write(blob)  # the WARC record as stored in the archive (gzip member)
    os.replace(path + '.part', path)
    return 'fetched'


def _wanted(rows):
    """200 captures of every feed, and of conditions pages from EOT-2016 only:
    from 2020 on those pages load alerts with JavaScript, so their HTML holds none."""
    return [r for r in rows if r['status'] == '200'
            and (r['kind'] == 'alerts_feed' or r['crawl'] == 'EOT-2016')]


def step_fetch():
    todo = _wanted(_read_jsonl('captures_index.jsonl.gz'))
    seen, uniq = set(), []
    for r in todo:
        p = _raw_path(r)
        if p not in seen:
            seen.add(p)
            uniq.append(r)
    c = collections.Counter()
    with cf.ThreadPoolExecutor(WORKERS) as ex:
        for i, res in enumerate(ex.map(_fetch_one, uniq), 1):
            c[res] += 1
            if i % 200 == 0:
                print(i, '/', len(uniq), dict(c), flush=True)
    print('fetch done', dict(c))


# ---------------------------------------------------------------- 3. parse

def _read_record(rec):
    raw = zlib.decompress(open(_raw_path(rec), 'rb').read(), 31)
    warc_head, http = raw.split(b'\r\n\r\n', 1)
    http_head, body = http.split(b'\r\n\r\n', 1)
    headers = {}
    for line in http_head.decode('latin-1').split('\r\n')[1:]:
        k, _, v = line.partition(':')
        headers[k.strip().lower()] = v.strip()
    n = headers.get('content-length')
    if n and n.isdigit():
        body = body[:int(n)]
    return headers, body


def _text(body):
    try:
        return body.decode('utf-8')
    except UnicodeDecodeError:
        return body.decode('cp1252', 'replace')


def _iso(ts):
    return f'{ts[:4]}-{ts[4:6]}-{ts[6:8]}T{ts[8:10]}:{ts[10:12]}:{ts[12:14]}Z'


def _clean(v, encoded):
    if not isinstance(v, str):
        return v
    if encoded:
        v = urllib.parse.unquote(v)
    return v.strip()


def _alert_rows(cap, feed):
    """One row per alert listed in one archived copy of a park's feed."""
    data = feed.get('CEDATA') if isinstance(feed, dict) else feed
    if not isinstance(data, list):
        return None
    # The 2016-17 format URL-encodes every text field (%20 for spaces).
    encoded = isinstance(feed, dict) and 'CHOOSERDATA' in feed
    shown = None
    if encoded:
        ids = ','.join(c.get('FIC_unique_id_list', '') for c in feed.get('CHOOSERDATA') or [])
        shown = [i for i in ids.split(',') if i]
    rows = []
    for pos, a in enumerate(data):
        if not isinstance(a, dict):
            continue
        f = {k: _clean(v, encoded) for k, v in a.items()}
        g = lambda k: f.get('FIC_' + k) or None  # noqa: E731
        content = {k: g(k) for k in ('title', 'description', 'category', 'internal_link', 'linkURL',
                                     'start_date', 'end_date', 'road_closure_name',
                                     'road_closure_description', 'road_closure_start_date',
                                     'road_closure_end_date')}
        rows.append({
            **cap,
            'position': pos,
            'alert_id': g('unique_id'),
            'alert_park_code': g('site_code'),
            'region_code': g('region_code'),
            'title': content['title'],
            'description': content['description'],
            'category': content['category'],
            'internal_link': content['internal_link'],
            'link_url': content['linkURL'],
            'start_date': content['start_date'],
            'end_date': content['end_date'],
            'timezone': g('timezone'),
            'road_closure': {k[13:]: content[k] for k in content if k.startswith('road_closure') and content[k]} or None,
            'shown_in_chooser': (g('unique_id') in shown) if shown is not None else None,
            'content_hash': hashlib.sha1(json.dumps(content, sort_keys=True).encode()).hexdigest()[:16],
            'raw_fields': f,
        })
    return rows


def step_parse():
    index = _read_jsonl('captures_index.jsonl.gz')
    captures, alerts, pages = [], [], []
    for r in index:
        cap = {
            'source': SOURCE, 'crawl': r['crawl'], 'kind': r['kind'],
            'captured_at': _iso(r['timestamp']), 'park_code': r['park_code'], 'lang': r['lang'],
            'url': r['url'], 'http_status': int(r['status']) if (r['status'] or '').isdigit() else None,
            'payload_digest': r['digest'], 'warc_filename': r['warc_filename'],
            'warc_offset': r['warc_offset'], 'warc_length': r['warc_length'],
        }
        if r not in _wanted([r]):
            cap['parse'] = 'not_fetched'
            captures.append(cap)
            continue
        headers, body = _read_record(r)
        cap['http_last_modified'] = headers.get('last-modified')
        cap['http_date'] = headers.get('date')
        cap['payload_bytes'] = len(body)
        if r['kind'] == 'conditions_page':
            a = analyze(_text(body))
            cap['parse'] = 'ok'
            cap['alert_count'] = None
            pages.append({**{k: cap[k] for k in ('source', 'crawl', 'captured_at', 'park_code', 'lang', 'url',
                                                  'payload_digest')},
                          'title': a.get('title'), 'alert_text_blocks': a.get('alert_text_blocks'),
                          'alert_text_chars': a.get('alert_text_chars')})
            captures.append(cap)
            continue
        text = _text(body).strip().lstrip('﻿')
        try:
            feed = json.loads(text) if text else None
        except ValueError:
            feed = None
        rows = _alert_rows({k: cap[k] for k in ('source', 'crawl', 'captured_at', 'park_code', 'lang', 'url',
                                               'payload_digest', 'http_last_modified')}, feed) if feed is not None else None
        if rows is None:
            cap['parse'] = 'empty' if not text else 'unparsed'
            cap['alert_count'] = None
        else:
            cap['parse'] = 'ok'
            cap['alert_count'] = len(rows)
            alerts.extend(rows)
        captures.append(cap)

    # Distinct alert versions: same park, alert id and content across captures.
    versions = {}
    for a in alerts:
        k = (a['park_code'], a['lang'], a['alert_id'], a['content_hash'])
        v = versions.get(k)
        if v is None:
            v = versions[k] = {
                'source': SOURCE, 'park_code': a['park_code'], 'lang': a['lang'], 'alert_id': a['alert_id'],
                'content_hash': a['content_hash'],
                **{f: a[f] for f in ('title', 'description', 'category', 'internal_link', 'link_url',
                                     'start_date', 'end_date', 'road_closure')},
                'first_seen': a['captured_at'], 'last_seen': a['captured_at'], 'crawls': set(), 'seen_at': [],
            }
        v['first_seen'] = min(v['first_seen'], a['captured_at'])
        v['last_seen'] = max(v['last_seen'], a['captured_at'])
        v['crawls'].add(a['crawl'])
        v['seen_at'].append(a['captured_at'])
    vrows = []
    for v in versions.values():
        v['crawls'] = sorted(v['crawls'])
        v['seen_at'] = sorted(set(v['seen_at']))
        v['capture_count'] = len(v['seen_at'])
        vrows.append(v)
    vrows.sort(key=lambda v: (v['park_code'], v['first_seen'], v['alert_id'] or ''))
    alerts.sort(key=lambda a: (a['park_code'], a['captured_at'], a['position']))

    _write_jsonl('eot_captures.jsonl.gz', captures)
    _write_jsonl('eot_alert_observations.jsonl.gz', alerts)
    _write_jsonl('eot_alert_versions.jsonl.gz', vrows)
    _write_jsonl('eot_conditions_pages.jsonl.gz', pages)
    summary = _summary(captures, alerts, vrows, pages)
    with open(os.path.join(OUT, 'summary.json'), 'w') as f:
        json.dump(summary, f, indent=1)
    print(json.dumps(summary['totals'], indent=1))


def _summary(captures, alerts, vrows, pages):
    feeds = [c for c in captures if c['kind'] == 'alerts_feed']
    ok = [c for c in feeds if c.get('parse') == 'ok']
    by_crawl = {}
    for crawl in CRAWLS:
        cs = [c for c in ok if c['crawl'] == crawl]
        days = collections.Counter(c['park_code'] for c in {(c['park_code'], c['captured_at'][:10]): c
                                                           for c in cs}.values())
        by_crawl[crawl] = {
            'feed_captures_indexed': sum(c['crawl'] == crawl for c in feeds),
            'feed_captures_ok': len(cs),
            'parks': len({c['park_code'] for c in cs}),
            'first': min((c['captured_at'] for c in cs), default=None),
            'last': max((c['captured_at'] for c in cs), default=None),
            'park_days': sum(days.values()),
            'max_days_one_park': max(days.values(), default=0),
            'captures_with_alerts': sum(1 for c in cs if c['alert_count']),
            'alert_observations': sum(a['crawl'] == crawl for a in alerts),
            'captures_by_month': dict(sorted(collections.Counter(c['captured_at'][:7] for c in cs).items())),
        }
    return {
        'totals': {
            'feed_captures_indexed': len(feeds),
            'feed_status': dict(collections.Counter(str(c['http_status']) for c in feeds)),
            'feed_parse': dict(collections.Counter(c.get('parse') for c in feeds)),
            'parks_with_feed': len({c['park_code'] for c in ok}),
            'alert_observations': len(alerts),
            'distinct_alert_ids': len({(a['park_code'], a['alert_id']) for a in alerts}),
            'distinct_alert_versions': len(vrows),
            'conditions_pages_indexed': sum(c['kind'] == 'conditions_page' for c in captures),
            'conditions_pages_parsed': len(pages),
            'conditions_pages_with_alert_text': sum(1 for p in pages if (p['alert_text_chars'] or 0) > 200),
            'feed_langs': dict(collections.Counter(c['lang'] for c in feeds)),
        },
        'by_crawl': by_crawl,
    }


STEPS = {'index': step_index, 'fetch': step_fetch, 'parse': step_parse}

if __name__ == '__main__':
    os.makedirs(OUT, exist_ok=True)
    for name in sys.argv[1:] or list(STEPS):
        STEPS[name]()
