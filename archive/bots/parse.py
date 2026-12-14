"""Parse the raw Parks Alerts bot posts into one row per alert post.

Input:  archive/bots-out/raw/{mastodon,bluesky}/*.jsonl  (from collect.py)
Output: archive/bots-out/parks_alerts_bot_posts.jsonl
        archive/bots-out/parks_alerts_bot_posts.csv
        archive/bots-out/parse_report.json   (counts, unparsed samples)

This is a separate dataset from the polled NPS API data. Every row carries
source = "parks_alerts_bot" and keeps the full post text and post URL, so a
row can always be traced back to the post it came from.

The bots post one alert per post, split into a self-reply thread when long
("(1/2)", "(2/2)"). Continuations are joined onto the first post, so one row
is one alert announcement. Post layout:

    Grand Canyon National Park #grca #nationalpark
    ⛔ Park Closure ⛔
    Issued: 3/1/2024 7:59 AM EST

    <alert title>

    <alert description>

    <link>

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
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.dirname(os.path.dirname(HERE))
BOTS_OUT = os.path.join(os.path.dirname(HERE), 'bots-out')
RAW = os.path.join(BOTS_OUT, 'raw')
SOURCE = 'parks_alerts_bot'
PARSER_VERSION = 2

FIELDS = ['source', 'platform', 'account', 'post_id', 'post_url', 'posted_at',
          'park_code', 'park_name', 'park_name_in_post', 'unit_type_tag', 'alert_category',
          'alert_title', 'alert_description', 'alert_url', 'issued_text', 'issued_at',
          'issued_time_is_midnight', 'thread_parts', 'text', 'parse_status', 'parser_version',
          'collected_file']

CATEGORIES = ['Park Closure', 'Closure', 'Danger', 'Caution', 'Information']
CATEGORY_BY_LOWER = {c.lower(): c for c in CATEGORIES}
HEADER_RE = re.compile(r'^(?P<name>.+?)\s+#(?P<code>[a-z]{4})\b(?:\s+#(?P<type>\w+))?\s*$', re.I)
ISSUED_RE = re.compile(r'^Issued:\s*(?P<v>.+?)\s*$', re.I)
ISSUED_PARSE_RE = re.compile(
    r'(\d{1,2})/(\d{1,2})/(\d{4})\s+(\d{1,2}):(\d{2})(?::(\d{2}))?\s*([AP]M)\s*([A-Z]{2,4})?', re.I)
TZ = {'EST': -5, 'EDT': -4, 'CST': -6, 'CDT': -5, 'MST': -7, 'MDT': -6, 'PST': -8, 'PDT': -7,
      'AKST': -9, 'AKDT': -8, 'HST': -10, 'UTC': 0, 'GMT': 0}
PART_RE = re.compile(r'\s*\((\d+)/(\d+)\)\s*$')
URL_RE = re.compile(r'https?://\S+')
URL_ONLY_RE = re.compile(r'^https?://\S+$')


def load_parks():
    with open(os.path.join(REPO, 'park-names-mapping.json'), encoding='utf-8') as f:
        return json.load(f)


def mastodon_text(content):
    content = re.sub(r'<br\s*/?>', '\n', content)
    content = re.sub(r'</p>\s*<p>', '\n\n', content)
    return html.unescape(re.sub(r'<[^>]+>', '', content)).strip()


def bluesky_text(post):
    """Post text with link facets expanded (Bluesky shortens link text)."""
    rec = post['record']
    b = rec.get('text', '').encode('utf-8')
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
    """Yield every raw post once, with its parent id when it is a self-reply."""
    seen = set()
    for path in sorted(glob.glob(os.path.join(RAW, 'mastodon', '*.jsonl'))):
        rel = os.path.relpath(path, BOTS_OUT).replace(os.sep, '/')
        with open(path, encoding='utf-8') as f:
            for line in f:
                s = json.loads(line)
                if s.get('reblog') or ('m', s['id']) in seen:
                    continue
                seen.add(('m', s['id']))
                own_reply = s.get('in_reply_to_account_id') == s['account']['id']
                yield {'platform': 'mastodon', 'account': s['account']['acct'], 'post_id': s['id'],
                       'parent_id': s.get('in_reply_to_id') if own_reply else None,
                       'post_url': s.get('url') or s.get('uri'), 'posted_at': s['created_at'],
                       'text': mastodon_text(s.get('content', '')),
                       'card_url': (s.get('card') or {}).get('url'), 'collected_file': rel}
    for path in sorted(glob.glob(os.path.join(RAW, 'bluesky', '*.jsonl'))):
        rel = os.path.relpath(path, BOTS_OUT).replace(os.sep, '/')
        with open(path, encoding='utf-8') as f:
            for line in f:
                p = json.loads(line)
                if ('b', p['uri']) in seen:
                    continue
                seen.add(('b', p['uri']))
                handle = p['author']['handle']
                parent = ((p['record'].get('reply') or {}).get('parent') or {}).get('uri')
                own_reply = bool(parent) and parent.split('/')[2] == p['author']['did']
                rkey = p['uri'].rsplit('/', 1)[-1]
                yield {'platform': 'bluesky', 'account': handle, 'post_id': p['uri'],
                       'parent_id': parent if own_reply else None,
                       'post_url': f'https://bsky.app/profile/{handle}/post/{rkey}',
                       'posted_at': p['record'].get('createdAt') or p.get('indexedAt'),
                       'text': bluesky_text(p), 'card_url': None, 'collected_file': rel}


def join_threads(posts):
    """Group self-reply chains under their first post. Returns (roots, orphans)."""
    by_id = {(p['platform'], p['post_id']): p for p in posts}
    children = collections.defaultdict(list)
    roots = []
    orphans = 0
    for p in posts:
        if p['parent_id'] and (p['platform'], p['parent_id']) in by_id:
            children[(p['platform'], p['parent_id'])].append(p)
        else:
            if p['parent_id']:
                orphans += 1  # parent is older than the collected window
            roots.append(p)
    for r in roots:
        parts, cur = [r], r
        while True:
            kids = sorted(children.get((cur['platform'], cur['post_id']), []), key=lambda k: k['posted_at'])
            if not kids:
                break
            cur = kids[0]
            parts.append(cur)
        r['parts'] = parts
    return roots, orphans


def join_text(parts):
    """Concatenate thread parts, dropping the (n/m) markers. Link lines that end a
    part (Bluesky adds the alert link after "(1/2)") move to the end of the text."""
    text, links = '', []
    for i, p in enumerate(parts):
        lines = [PART_RE.sub('', l) for l in p['text'].rstrip().splitlines()]
        while lines and URL_ONLY_RE.match(lines[-1].strip()) and len(lines) > 1:
            links.insert(0, lines.pop().strip())
        t = '\n'.join(lines)
        if URL_ONLY_RE.match(t.strip()):  # a part that is only a link
            links.append(t.strip())
            continue
        # The bots split mid-sentence, so parts join with a space.
        text = t if i == 0 else text.rstrip() + ' ' + t.lstrip()
    for u in links:
        if u not in text:
            text = text.rstrip() + '\n\n' + u
    return text.strip()


def parse_issued(v):
    m = ISSUED_PARSE_RE.search(v or '')
    if not m:
        return None, None
    mo, d, y, h, mi, sec, ampm, tz = m.groups()
    h = int(h) % 12 + (12 if ampm.upper() == 'PM' else 0)
    local = dt.datetime(int(y), int(mo), int(d), h, int(mi), int(sec or 0))
    midnight = local.hour == 0 and local.minute == 0
    off = TZ.get((tz or '').upper())
    if off is None:
        return local.isoformat(), midnight
    utc = local - dt.timedelta(hours=off)
    return utc.strftime('%Y-%m-%dT%H:%M:%SZ'), midnight


def to_utc(ts):
    t = dt.datetime.fromisoformat(ts.replace('Z', '+00:00'))
    return t.astimezone(dt.timezone.utc).strftime('%Y-%m-%dT%H:%M:%S.%f')[:-3] + 'Z'


def parse_alert(text, names):
    """Split the joined post text into header fields, title, description and link."""
    lines = text.splitlines()
    out = {'park_code': None, 'park_name': None, 'park_name_in_post': None, 'unit_type_tag': None,
           'alert_category': None, 'alert_title': None, 'alert_description': None,
           'issued_text': None}
    if not lines:
        return out, 'empty'
    if lines[0].lstrip().lower().startswith('[programming note]'):
        return out, 'programming_note'
    h = HEADER_RE.match(lines[0].strip())
    if not h:
        return out, 'no_header'
    code = h.group('code').lower()
    out.update(park_code=code, park_name=names.get(code), park_name_in_post=h.group('name').strip(),
               unit_type_tag=(h.group('type') or '').lower() or None)
    i = 1
    # Category line is the category between emoji, e.g. "ℹ️ Information ℹ️".
    cat = re.sub(r'[^A-Za-z ]', '', lines[i]).strip().lower() if i < len(lines) else ''
    if cat in CATEGORY_BY_LOWER:
        out['alert_category'] = CATEGORY_BY_LOWER[cat]
        i += 1
    if i < len(lines) and ISSUED_RE.match(lines[i].strip()):
        out['issued_text'] = ISSUED_RE.match(lines[i].strip()).group('v')
        i += 1
    # Remaining blocks: title, then description; trailing link-only lines are links.
    body = '\n'.join(lines[i:]).strip()
    blocks = [b.strip() for b in re.split(r'\n\s*\n', body) if b.strip()]
    while blocks and not URL_RE.sub('', blocks[-1]).strip():
        blocks.pop()
    if blocks:
        out['alert_title'] = blocks[0]
        out['alert_description'] = '\n\n'.join(blocks[1:]) or None
    status = 'ok' if out['alert_title'] else 'no_title'
    if status == 'ok' and code not in names:
        status = 'unknown_park_code'
    return out, status


def main():
    names = load_parks()
    roots, orphans = join_threads(list(iter_raw()))
    rows = []
    for r in roots:
        text = join_text(r['parts'])
        fields, status = parse_alert(text, names)
        urls = [u.rstrip('.,)') for u in URL_RE.findall(text)]
        if r.get('card_url'):
            urls.append(r['card_url'])
        nps = [u for u in urls if 'nps.gov' in u]
        issued_at, midnight = parse_issued(fields['issued_text'])
        if status == 'no_header' and r['parent_id']:
            status = 'orphan_continuation'
        rows.append({
            'source': SOURCE, 'platform': r['platform'], 'account': r['account'],
            'post_id': r['post_id'], 'post_url': r['post_url'], 'posted_at': to_utc(r['posted_at']),
            **fields,
            'alert_url': (nps or urls or [None])[0],
            'issued_at': issued_at, 'issued_time_is_midnight': midnight,
            'thread_parts': len(r['parts']), 'text': text, 'parse_status': status,
            'parser_version': PARSER_VERSION, 'collected_file': r['collected_file'],
        })
    rows.sort(key=lambda x: (x['posted_at'], x['platform'], x['post_id']))

    out = os.path.join(BOTS_OUT, 'parks_alerts_bot_posts')
    with open(out + '.jsonl', 'w', encoding='utf-8') as f:
        for r in rows:
            f.write(json.dumps(r, ensure_ascii=False) + '\n')
    with open(out + '.csv', 'w', encoding='utf-8', newline='') as f:
        w = csv.DictWriter(f, fieldnames=FIELDS)
        w.writeheader()
        w.writerows(rows)

    by_month = collections.Counter((r['platform'], r['posted_at'][:7]) for r in rows if r['parse_status'] == 'ok')
    midnight_by_month = collections.Counter(r['posted_at'][:7] for r in rows if r['issued_time_is_midnight'])
    report = {
        'rows': len(rows),
        'raw_posts': sum(len(r['parts']) for r in roots),
        'continuations_joined': sum(len(r['parts']) - 1 for r in roots),
        'orphan_continuations': orphans,
        'by_platform': dict(collections.Counter(r['platform'] for r in rows)),
        'by_account': dict(collections.Counter(f"{r['platform']}:{r['account']}" for r in rows).most_common()),
        'parse_status': dict(collections.Counter(r['parse_status'] for r in rows)),
        'categories': dict(collections.Counter(r['alert_category'] for r in rows).most_common()),
        'parks_covered': len({r['park_code'] for r in rows if r['parse_status'] == 'ok'}),
        'parks_covered_by_platform': {p: len({r['park_code'] for r in rows if r['platform'] == p and r['parse_status'] == 'ok'})
                                      for p in ('mastodon', 'bluesky')},
        'first_post': rows[0]['posted_at'] if rows else None,
        'last_post': rows[-1]['posted_at'] if rows else None,
        'ok_posts_per_month': {f'{k[0]} {k[1]}': v for k, v in sorted(by_month.items())},
        'midnight_issued_per_month': dict(sorted(midnight_by_month.items())),
        'samples_ok': [r['text'] for r in rows if r['parse_status'] == 'ok' and r['thread_parts'] > 1][:5],
        'samples_not_ok': [f"[{r['parse_status']}] {r['text']}" for r in rows if r['parse_status'] != 'ok'][:40],
    }
    with open(os.path.join(BOTS_OUT, 'parse_report.json'), 'w', encoding='utf-8') as f:
        json.dump(report, f, indent=1, ensure_ascii=False)
    print(json.dumps({k: report[k] for k in ('rows', 'raw_posts', 'continuations_joined', 'orphan_continuations',
                                             'by_platform', 'parse_status', 'parks_covered',
                                             'first_post', 'last_post')}, indent=1))


if __name__ == '__main__':
    sys.stdout.reconfigure(encoding='utf-8', errors='replace')
    main()
