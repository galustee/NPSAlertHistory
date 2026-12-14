"""Parse the raw Parks Alerts bot posts into one row per post.

Input:  archive/bots-out/raw/{mastodon,bluesky}/*.jsonl  (from collect.py)
Output: archive/bots-out/parks_alerts_bot_posts.jsonl
        archive/bots-out/parks_alerts_bot_posts.csv
        archive/bots-out/parse_report.json   (counts, unparsed samples)

This is a separate dataset from the polled NPS API data. Every row carries
source = "parks_alerts_bot" and keeps the full post text and post URL, so a
row can always be traced back to the post it came from.

Usage (from the repo root): python -I archive/bots/parse.py
"""
import collections
import csv
import datetime as dt
import glob
import html
import json
import os
import re

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.dirname(os.path.dirname(HERE))
BOTS_OUT = os.path.join(os.path.dirname(HERE), 'bots-out')
RAW = os.path.join(BOTS_OUT, 'raw')
SOURCE = 'parks_alerts_bot'
PARSER_VERSION = 1

FIELDS = ['source', 'platform', 'account', 'post_id', 'post_url', 'posted_at',
          'park_code', 'park_name', 'alert_category', 'alert_title', 'alert_url',
          'issued_text', 'text', 'parse_status', 'parser_version', 'collected_file']

CATEGORIES = ['Park Closure', 'Closure', 'Danger', 'Caution', 'Information']
CATEGORY_RE = re.compile(r'\b(' + '|'.join(CATEGORIES) + r')\b', re.I)
URL_RE = re.compile(r'https?://\S+')
NPS_URL_RE = re.compile(r'https?://(?:www\.|home\.)?nps\.gov/([a-z]{4})(?:/|\b)', re.I)
ISSUED_RE = re.compile(r'(\d{1,2}/\d{1,2}/\d{4}(?:,?\s+(?:at\s+)?\d{1,2}:\d{2}\s*[AP]M(?:\s+[A-Z]{2,4})?)?)', re.I)
HASHTAG_RE = re.compile(r'(?:^|\s)#\w+')


def load_parks():
    with open(os.path.join(REPO, 'park-names-mapping.json'), encoding='utf-8') as f:
        names = json.load(f)
    by_name = {}
    for code, name in names.items():
        if re.fullmatch(r'[a-z]{4}', code or ''):
            by_name[name.lower()] = code
    # Longest names first so "Grand Canyon-Parashant" wins over "Grand Canyon".
    pattern = re.compile(r'\b(' + '|'.join(re.escape(n) for n in sorted(by_name, key=len, reverse=True)) + r')\b', re.I)
    return names, by_name, pattern


def mastodon_text(content):
    content = re.sub(r'<br\s*/?>', '\n', content)
    content = re.sub(r'</p>\s*<p>', '\n\n', content)
    return html.unescape(re.sub(r'<[^>]+>', '', content)).strip()


def bluesky_text(post):
    """Post text with link facets expanded (Bluesky shortens link text)."""
    rec = post['record']
    text = rec.get('text', '')
    b = text.encode('utf-8')
    links = []
    for f in rec.get('facets') or []:
        for feat in f.get('features', []):
            if feat.get('$type') == 'app.bsky.richtext.facet#link':
                links.append((f['index']['byteStart'], f['index']['byteEnd'], feat['uri']))
    for start, end, uri in sorted(links, reverse=True):
        b = b[:start] + uri.encode('utf-8') + b[end:]
    text = b.decode('utf-8', 'replace')
    embed = (post.get('embed') or {}).get('external') or (rec.get('embed') or {}).get('external')
    if embed and embed.get('uri') and embed['uri'] not in text:
        text += '\n' + embed['uri']
    return text


def iter_raw():
    for path in sorted(glob.glob(os.path.join(RAW, 'mastodon', '*.jsonl'))):
        with open(path, encoding='utf-8') as f:
            for line in f:
                s = json.loads(line)
                if s.get('reblog'):
                    continue
                yield {'platform': 'mastodon', 'account': s['account']['acct'], 'post_id': s['id'],
                       'post_url': s.get('url') or s.get('uri'), 'posted_at': s['created_at'],
                       'text': mastodon_text(s.get('content', '')),
                       'card_url': (s.get('card') or {}).get('url'),
                       'collected_file': os.path.relpath(path, BOTS_OUT).replace(os.sep, '/')}
    for path in sorted(glob.glob(os.path.join(RAW, 'bluesky', '*.jsonl'))):
        with open(path, encoding='utf-8') as f:
            for line in f:
                p = json.loads(line)
                handle = p['author']['handle']
                rkey = p['uri'].rsplit('/', 1)[-1]
                yield {'platform': 'bluesky', 'account': handle, 'post_id': p['uri'],
                       'post_url': f'https://bsky.app/profile/{handle}/post/{rkey}',
                       'posted_at': p['record'].get('createdAt') or p.get('indexedAt'),
                       'text': bluesky_text(p), 'card_url': None,
                       'collected_file': os.path.relpath(path, BOTS_OUT).replace(os.sep, '/')}


def to_utc(ts):
    t = dt.datetime.fromisoformat(ts.replace('Z', '+00:00'))
    return t.astimezone(dt.timezone.utc).strftime('%Y-%m-%dT%H:%M:%S.%f')[:-3] + 'Z'


def parse_post(p, names, by_name, park_re):
    text = p['text']
    urls = [u.rstrip('.,)') for u in URL_RE.findall(text)]
    if p.get('card_url'):
        urls.append(p['card_url'])
    nps_urls = [u for u in urls if 'nps.gov' in u]
    alert_url = nps_urls[0] if nps_urls else (urls[0] if urls else None)

    code = None
    for u in nps_urls:
        m = NPS_URL_RE.match(u)
        if m and m.group(1).lower() in names:
            code = m.group(1).lower()
            break
    park_name = None
    m = park_re.search(text)
    if m:
        park_name = names[by_name[m.group(1).lower()]]
        code = code or by_name[m.group(1).lower()]
    elif code:
        park_name = names.get(code)

    cat = CATEGORY_RE.search(text)
    issued = ISSUED_RE.search(text)

    # Title: first non-empty line that isn't only the park name, a category, a date or a link.
    title = None
    for line in text.splitlines():
        line = HASHTAG_RE.sub('', URL_RE.sub('', line)).strip(' -–—:|')
        if not line:
            continue
        stripped = line
        if park_name:
            stripped = re.sub(re.escape(park_name), '', stripped, flags=re.I)
        stripped = CATEGORY_RE.sub('', ISSUED_RE.sub('', stripped)).strip(' -–—:|,()[]')
        if len(stripped) >= 8:
            title = line
            break

    status = 'ok' if (code and title) else ('no_park' if not code else 'no_title')
    return {
        'source': SOURCE, 'platform': p['platform'], 'account': p['account'],
        'post_id': p['post_id'], 'post_url': p['post_url'], 'posted_at': to_utc(p['posted_at']),
        'park_code': code, 'park_name': park_name,
        'alert_category': cat.group(1).title() if cat else None,
        'alert_title': title, 'alert_url': alert_url,
        'issued_text': issued.group(1) if issued else None,
        'text': text, 'parse_status': status, 'parser_version': PARSER_VERSION,
        'collected_file': p['collected_file'],
    }


def main():
    names, by_name, park_re = load_parks()
    rows, seen = [], set()
    for p in iter_raw():
        key = (p['platform'], p['post_id'])
        if key in seen:
            continue
        seen.add(key)
        rows.append(parse_post(p, names, by_name, park_re))
    rows.sort(key=lambda r: (r['posted_at'], r['platform'], r['post_id']))

    out = os.path.join(BOTS_OUT, 'parks_alerts_bot_posts')
    with open(out + '.jsonl', 'w', encoding='utf-8') as f:
        for r in rows:
            f.write(json.dumps(r, ensure_ascii=False) + '\n')
    with open(out + '.csv', 'w', encoding='utf-8', newline='') as f:
        w = csv.DictWriter(f, fieldnames=FIELDS)
        w.writeheader()
        w.writerows(rows)

    status = collections.Counter(r['parse_status'] for r in rows)
    by_month = collections.Counter((r['platform'], r['posted_at'][:7]) for r in rows)
    report = {
        'rows': len(rows),
        'by_platform': dict(collections.Counter(r['platform'] for r in rows)),
        'by_account': dict(collections.Counter(f"{r['platform']}:{r['account']}" for r in rows).most_common()),
        'parse_status': dict(status),
        'categories': dict(collections.Counter(r['alert_category'] for r in rows).most_common()),
        'parks_covered': len({r['park_code'] for r in rows if r['park_code']}),
        'first_post': rows[0]['posted_at'] if rows else None,
        'last_post': rows[-1]['posted_at'] if rows else None,
        'posts_per_month': {f'{k[0]} {k[1]}': v for k, v in sorted(by_month.items())},
        'samples_ok': [r['text'] for r in rows if r['parse_status'] == 'ok'][:5],
        'samples_unparsed': [r['text'] for r in rows if r['parse_status'] != 'ok'][:25],
    }
    with open(os.path.join(BOTS_OUT, 'parse_report.json'), 'w', encoding='utf-8') as f:
        json.dump(report, f, indent=1, ensure_ascii=False)
    print(json.dumps({k: report[k] for k in ('rows', 'by_platform', 'parse_status', 'parks_covered',
                                             'first_post', 'last_post')}, indent=1))


if __name__ == '__main__':
    main()
