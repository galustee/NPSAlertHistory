"""Phase 1 feasibility probe for the archive backfill.

Checks, for a handful of parks and years, whether archived nps.gov pages carry
alert text in the HTML (server rendered) or only load it with JavaScript, which
alert/feed URLs were archived, whether Wayback holds captures of the NPS alerts
API, and how much Common Crawl has. Writes archive/probe-out/.
Run: python -I archive/probe.py   (from the repo root)
"""
import collections
import gzip
import json
import os
import sys
import urllib.parse

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from analyze import analyze  # noqa: E402
from fetch import get, get_json  # noqa: E402

PARKS = ['yose', 'yell', 'grsm', 'jotr', 'cabr']
YEARS = [2018, 2021, 2024]
PAGES = ['planyourvisit/conditions.htm', 'index.htm']
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'probe-out')
CDX = 'https://web.archive.org/cdx/search/cdx'


def cdx(**params):
    params.setdefault('output', 'json')
    status, rows = get_json(CDX + '?' + urllib.parse.urlencode(params, doseq=True), timeout=120)
    if not rows:
        return status, []
    head, *rest = rows
    return status, [dict(zip(head, r)) for r in rest]


def save_raw(kind, name, body):
    path = os.path.join(OUT, 'raw', kind, name + '.html.gz')
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with gzip.open(path, 'wb') as f:
        f.write(body)
    return os.path.relpath(path, OUT)


def wayback_pages(report):
    out = report['wayback_pages'] = []
    for code in PARKS:
        for page in PAGES:
            url = f'nps.gov/{code}/{page}'
            _, monthly = cdx(url=url, filter='statuscode:200', collapse='timestamp:6', fl='timestamp')
            by_year = collections.Counter(r['timestamp'][:4] for r in monthly)
            for year in YEARS:
                st, rows = cdx(url=url, filter='statuscode:200', collapse='digest',
                               fl='timestamp,original,digest', **{'from': f'{year}0101', 'to': f'{year}1231'})
                entry = {'park': code, 'page': page, 'year': year, 'cdx_status': st,
                         'distinct_captures': len(rows), 'months_with_capture': by_year.get(str(year), 0)}
                if rows:
                    pick = min(rows, key=lambda r: abs(int(r['timestamp'][4:8]) - 701))
                    snap = f"https://web.archive.org/web/{pick['timestamp']}id_/{pick['original']}"
                    st2, body = get(snap, timeout=120)
                    entry.update(snapshot=snap, fetch_status=st2)
                    if st2 == 200:
                        entry['raw'] = save_raw('wayback', f"{code}-{page.replace('/', '_')}-{pick['timestamp']}", body)
                        entry['analysis'] = analyze(body.decode('utf-8', 'replace'))
                out.append(entry)
                print(code, page, year, entry.get('distinct_captures'), entry.get('fetch_status'), flush=True)


def wayback_feeds(report):
    """Archived alert/feed/JSON URLs under each park, and archived API responses."""
    feeds = report['wayback_feed_urls'] = {}
    for code in PARKS:
        st, rows = cdx(url=f'nps.gov/{code}/', matchType='prefix', collapse='urlkey',
                       filter=['statuscode:200', 'original:.*([Aa]lert|rss|feed|\\.xml|\\.json).*'],
                       fl='original,timestamp,mimetype', limit='500')
        feeds[code] = {'status': st, 'count': len(rows), 'urls': rows[:60]}
    api = report['wayback_nps_api'] = {}
    for prefix in ('developer.nps.gov/api/v1/alerts', 'developer.nps.gov/api/v0/alerts',
                   'developer.nps.gov/api/v1/newsreleases'):
        st, rows = cdx(url=prefix, matchType='prefix', fl='timestamp,original,statuscode,mimetype,length', limit='5000')
        api[prefix] = {'status': st, 'captures': len(rows),
                       'by_year_and_status': dict(collections.Counter(f"{r['timestamp'][:4]}:{r['statuscode']}" for r in rows)),
                       'sample': rows[:15]}
        ok = [r for r in rows if r['statuscode'] == '200']
        if ok:
            pick = ok[len(ok) // 2]
            st2, body = get(f"https://web.archive.org/web/{pick['timestamp']}id_/{pick['original']}")
            api[prefix]['sample_fetch'] = {'status': st2, 'url': pick['original'], 'timestamp': pick['timestamp'],
                                           'head': body[:1500].decode('utf-8', 'replace')}


def discovered_urls(report):
    """CDX capture counts for alert/JSON URLs referenced inside the fetched pages."""
    seen = collections.Counter()
    for e in report['wayback_pages']:
        for u in e.get('analysis', {}).get('alert_or_feed_urls', []):
            if u.startswith('//'):
                u = 'https:' + u
            elif u.startswith('/'):
                u = 'https://www.nps.gov' + u
            seen[u.split('?')[0]] += 1
    out = report['discovered_url_captures'] = []
    for u, refs in seen.most_common(25):
        st, rows = cdx(url=u, matchType='prefix', fl='timestamp,statuscode', limit='3000')
        out.append({'url': u, 'referenced_by_pages': refs, 'status': st, 'captures': len(rows),
                    'by_year': dict(collections.Counter(r['timestamp'][:4] for r in rows))})


def common_crawl(report):
    cc = report['common_crawl'] = {}
    st, crawls = get_json('https://index.commoncrawl.org/collinfo.json')
    cc['collinfo_status'] = st
    if not crawls:
        return
    cc['crawl_count'] = len(crawls)
    by_year = collections.defaultdict(list)
    for c in crawls:
        y = c['id'].split('-')[2]
        if y.isdigit():
            by_year[int(y)].append(c)
    cc['crawls_per_year'] = {y: len(v) for y, v in sorted(by_year.items())}
    hits = cc['hits'] = []
    fetched = set()
    for year in YEARS:
        for c in by_year.get(year, []):
            for code in PARKS:
                for page in PAGES:
                    q = urllib.parse.urlencode({'url': f'www.nps.gov/{code}/{page}', 'output': 'json'})
                    st, recs = get_json(f"{c['cdx-api']}?{q}", timeout=90)
                    recs = [r for r in (recs or []) if r.get('status') == '200']
                    if not recs:
                        continue
                    r = recs[0]
                    hit = {'crawl': c['id'], 'park': code, 'page': page, 'timestamp': r['timestamp']}
                    if (year, page) not in fetched:  # byte-range test, one per year and page
                        fetched.add((year, page))
                        off, ln = int(r['offset']), int(r['length'])
                        st2, warc = get(f"https://data.commoncrawl.org/{r['filename']}",
                                        headers={'Range': f'bytes={off}-{off + ln - 1}', 'Accept-Encoding': 'identity'})
                        hit['range_status'] = st2
                        if st2 in (200, 206):
                            rec = gzip.decompress(warc)
                            # WARC headers, blank line, HTTP headers, blank line, body
                            body = rec.split(b'\r\n\r\n', 2)[-1]
                            hit['raw'] = save_raw('commoncrawl', f"{code}-{page.replace('/', '_')}-{r['timestamp']}", body)
                            hit['analysis'] = analyze(body.decode('utf-8', 'replace'))
                    hits.append(hit)
    summary = collections.Counter((h['park'], h['page'], h['crawl'][8:12]) for h in hits)
    cc['captures_by_park_page_year'] = {f'{p}|{pg}|{y}': n for (p, pg, y), n in sorted(summary.items())}
    # Whole-site test: can one domain query list every park's conditions page?
    if by_year.get(2024):
        c = by_year[2024][0]
        q = urllib.parse.urlencode({'url': 'www.nps.gov/*', 'showNumPages': 'true'})
        st, pages = get_json(f"{c['cdx-api']}?{q}")
        cc['domain_query_2024'] = {'crawl': c['id'], 'status': st, 'pages': pages}


def main():
    os.makedirs(OUT, exist_ok=True)
    report = {}
    steps = [wayback_pages, wayback_feeds, discovered_urls, common_crawl]
    only = sys.argv[1:]
    for step in steps:
        if only and step.__name__ not in only:
            continue
        try:
            step(report)
        except Exception as e:  # keep the other steps' results
            report.setdefault('errors', {})[step.__name__] = repr(e)
        with open(os.path.join(OUT, 'probe.json'), 'w') as f:
            json.dump(report, f, indent=1, default=str)
    print('done', list(report))


if __name__ == '__main__':
    main()
