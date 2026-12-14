"""Collect the Parks Alerts bot posts (Mastodon and Bluesky) as raw JSONL.

Read-only use of public, unauthenticated APIs: no login, and nothing is posted,
followed or messaged. Requests are paced (MIN_INTERVAL seconds per host) and
back off on 429/5xx, honouring Retry-After and rate-limit reset headers.

Output (one file per account, one API object per line, newest first as fetched):
  archive/bots-out/raw/mastodon/<acct>.jsonl
  archive/bots-out/raw/bluesky/<handle>.jsonl
  archive/bots-out/raw/state.json         resume state per account
  archive/bots-out/raw/accounts.json      accounts found by discovery

Usage (from the repo root):
  python -I archive/bots/collect.py discover            # list candidate accounts
  python -I archive/bots/collect.py collect             # pull every account in accounts.json
  python -I archive/bots/collect.py collect --account mastodon:NatlParksAlerts_Monuments@mastodon.social
Running collect again resumes: it finishes older history, then fetches posts newer
than the newest one already saved.
"""
import argparse
import datetime as dt
import gzip
import json
import os
import sys
import time
import urllib.error
import urllib.parse
import urllib.request

USER_AGENT = 'LandlogArchiveBackfill/0.1 (+https://landlog.io)'
MIN_INTERVAL = 1.0  # seconds between requests to one host
SINCE = '2023-12-01T00:00:00Z'  # bots started ~Jan 2024; stop paging back past this

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(os.path.dirname(HERE), 'bots-out', 'raw')
MASTODON_HOST = 'mastodon.social'
BSKY = 'https://public.api.bsky.app/xrpc'
BSKY_FILTER = 'posts_and_author_threads'

# Search terms used to find the bot accounts. Discovery only lists candidates;
# accounts.json decides what is collected (edit it by hand if needed).
MASTODON_QUERIES = ['NatlParksAlerts', 'National Parks Alerts', 'Parks Alerts']
BSKY_QUERIES = ['NatlParksAlerts', 'National Parks Alerts', 'Parks Alerts', 'nps alerts']

_last = {}


def _throttle(host):
    wait = _last.get(host, 0) + MIN_INTERVAL - time.monotonic()
    if wait > 0:
        time.sleep(wait)
    _last[host] = time.monotonic()


def _rate_wait(headers, default):
    ra = headers.get('Retry-After') if headers else None
    if ra and ra.isdigit():
        return int(ra)
    reset = headers.get('X-RateLimit-Reset') or headers.get('RateLimit-Reset') if headers else None
    if reset:
        try:
            if reset.isdigit():  # Bluesky: epoch seconds
                return max(1, int(reset) - int(time.time()))
            t = dt.datetime.fromisoformat(reset.replace('Z', '+00:00'))  # Mastodon: ISO time
            return max(1, int((t - dt.datetime.now(dt.timezone.utc)).total_seconds()) + 1)
        except ValueError:
            pass
    return default


def get_json(url, retries=6):
    """GET url and parse JSON. Returns (status, data, headers)."""
    host = url.split('/')[2]
    delay = 5
    for attempt in range(retries + 1):
        _throttle(host)
        req = urllib.request.Request(url, headers={'User-Agent': USER_AGENT, 'Accept': 'application/json',
                                                   'Accept-Encoding': 'gzip'})
        try:
            with urllib.request.urlopen(req, timeout=60) as r:
                body = r.read()
                if r.headers.get('Content-Encoding') == 'gzip':
                    body = gzip.decompress(body)
                # Slow down before we hit the limit rather than after.
                remaining = r.headers.get('X-RateLimit-Remaining') or r.headers.get('RateLimit-Remaining')
                if remaining and remaining.isdigit() and int(remaining) < 5:
                    time.sleep(min(_rate_wait(r.headers, 60), 900))
                return r.status, json.loads(body), r.headers
        except urllib.error.HTTPError as e:
            if e.code in (429, 500, 502, 503, 504) and attempt < retries:
                wait = min(_rate_wait(e.headers, delay), 900)
                print(f'  {e.code} from {host}; waiting {wait}s', flush=True)
                time.sleep(wait)
                delay = min(delay * 2, 300)
                continue
            body = e.read() if e.fp else b''
            try:
                return e.code, json.loads(body), e.headers
            except ValueError:
                return e.code, None, e.headers
        except (urllib.error.URLError, TimeoutError, ConnectionError) as e:
            if attempt < retries:
                print(f'  network error {e}; retry in {delay}s', flush=True)
                time.sleep(delay)
                delay = min(delay * 2, 300)
                continue
            raise
    return 0, None, None


def q(base, **params):
    return base + '?' + urllib.parse.urlencode({k: v for k, v in params.items() if v is not None})


def load_json(path, default):
    try:
        with open(path, encoding='utf-8') as f:
            return json.load(f)
    except FileNotFoundError:
        return default


def save_json(path, data):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    tmp = path + '.tmp'
    with open(tmp, 'w', encoding='utf-8') as f:
        json.dump(data, f, indent=1, ensure_ascii=False)
    os.replace(tmp, path)


# ---------------------------------------------------------------- discovery

def discover():
    found = {}
    for term in MASTODON_QUERIES:
        st, data, _ = get_json(q(f'https://{MASTODON_HOST}/api/v2/search', q=term, type='accounts', limit=40))
        if st != 200:
            print(f'mastodon search {term!r}: HTTP {st} {str(data)[:200]}')
            continue
        for a in data.get('accounts', []):
            if not a.get('bot') and 'alert' not in (a.get('acct', '') + a.get('display_name', '')).lower():
                continue
            acct = a['acct'] if '@' in a['acct'] else f"{a['acct']}@{MASTODON_HOST}"
            found[f'mastodon:{acct}'] = {
                'platform': 'mastodon', 'acct': acct, 'id': a['id'], 'url': a.get('url'),
                'display_name': a.get('display_name'), 'statuses_count': a.get('statuses_count'),
                'created_at': a.get('created_at'), 'bot': a.get('bot'), 'note': a.get('note', '')[:300]}
    for term in BSKY_QUERIES:
        cursor = None
        for _ in range(3):
            st, data, _ = get_json(q(f'{BSKY}/app.bsky.actor.searchActors', q=term, limit=100, cursor=cursor))
            if st != 200:
                print(f'bluesky search {term!r}: HTTP {st} {str(data)[:200]}')
                break
            for a in data.get('actors', []):
                text = (a.get('handle', '') + ' ' + (a.get('displayName') or '') + ' ' + (a.get('description') or '')).lower()
                if 'alert' not in text or ('park' not in text and 'nps' not in text and 'monument' not in text):
                    continue
                found[f"bluesky:{a['handle']}"] = {
                    'platform': 'bluesky', 'handle': a['handle'], 'did': a['did'],
                    'display_name': a.get('displayName'), 'description': (a.get('description') or '')[:300]}
            cursor = data.get('cursor')
            if not cursor:
                break
    # Bluesky search results omit post counts; fetch profiles for them.
    for key, a in found.items():
        if a['platform'] == 'bluesky':
            st, p, _ = get_json(q(f'{BSKY}/app.bsky.actor.getProfile', actor=a['did']))
            if st == 200:
                a['posts_count'] = p.get('postsCount')
                a['created_at'] = p.get('createdAt')
    path = os.path.join(OUT, 'accounts.json')
    old = load_json(path, {})
    for k, v in found.items():
        v['collect'] = old.get(k, {}).get('collect', True)
    old.update(found)
    save_json(path, old)
    for k, v in sorted(old.items()):
        n = v.get('statuses_count') or v.get('posts_count')
        print(f"{'Y' if v.get('collect') else '-'} {k:70} posts={n} {v.get('display_name')!r}")
    print(f'{len(old)} accounts in {path}. Set "collect": false on any that are not the Parks Alerts bots.')


# ---------------------------------------------------------------- collection

def append(path, rows):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, 'a', encoding='utf-8') as f:
        for r in rows:
            f.write(json.dumps(r, ensure_ascii=False) + '\n')


def collect_mastodon(acct_key, acc, state):
    """Page /api/v1/accounts/:id/statuses back to SINCE, then forward with min_id."""
    path = os.path.join(OUT, 'mastodon', acc['acct'].replace('@', '_at_') + '.jsonl')
    base = f"https://{MASTODON_HOST}/api/v1/accounts/{acc['id']}/statuses"
    s = state.setdefault(acct_key, {})
    n = 0
    # 1) older history
    while not s.get('backfill_done'):
        st, rows, _ = get_json(q(base, limit=40, exclude_reblogs='true', max_id=s.get('oldest_id')))
        if st != 200:
            print(f'  {acct_key}: HTTP {st} {str(rows)[:200]}')
            return n
        if not rows:
            s['backfill_done'] = True
            break
        append(path, rows)
        n += len(rows)
        s['oldest_id'] = rows[-1]['id']
        s.setdefault('newest_id', rows[0]['id'])
        if rows[-1]['created_at'] < SINCE:
            s['backfill_done'] = True
        save_json(os.path.join(OUT, 'state.json'), state)
    # 2) newer posts since the last run (min_id returns the page just above it, oldest first)
    while s.get('newest_id'):
        st, rows, _ = get_json(q(base, limit=40, exclude_reblogs='true', min_id=s['newest_id']))
        if st != 200 or not rows:
            break
        rows = sorted(rows, key=lambda r: int(r['id']), reverse=True)
        append(path, rows)
        n += len(rows)
        s['newest_id'] = rows[0]['id']
        save_json(os.path.join(OUT, 'state.json'), state)
    return n


def collect_bluesky(acct_key, acc, state):
    """Page app.bsky.feed.getAuthorFeed back to SINCE: own posts plus the bot's own
    thread continuations ("(2/2)" replies), no reposts."""
    path = os.path.join(OUT, 'bluesky', acc['handle'] + '.jsonl')
    s = state.setdefault(acct_key, {})
    if s.get('filter') != BSKY_FILTER:
        # Earlier runs used posts_no_replies, which drops the continuations: start over.
        s.clear()
        s['filter'] = BSKY_FILTER
        if os.path.exists(path):
            os.remove(path)
    n = 0

    def page(cursor):
        return get_json(q(f'{BSKY}/app.bsky.feed.getAuthorFeed', actor=acc['did'], limit=100,
                          filter=BSKY_FILTER, cursor=cursor))

    def own_posts(feed):
        return [i['post'] for i in feed if not i.get('reason') and i['post']['author']['did'] == acc['did']]

    while not s.get('backfill_done'):
        st, data, _ = page(s.get('cursor'))
        if st != 200:
            print(f'  {acct_key}: HTTP {st} {str(data)[:200]}')
            return n
        posts = own_posts(data.get('feed', []))
        append(path, posts)
        n += len(posts)
        if posts:
            s.setdefault('newest_at', posts[0]['indexedAt'])
        s['cursor'] = data.get('cursor')
        oldest = posts[-1]['record'].get('createdAt', '') if posts else ''
        if not s['cursor'] or (oldest and oldest < SINCE):
            s['backfill_done'] = True
        save_json(os.path.join(OUT, 'state.json'), state)
    # Newer posts: walk from the top until we reach what we already have.
    if s.get('newest_at') and n == 0:
        cursor, newest, fresh = None, s['newest_at'], []
        while True:
            st, data, _ = page(cursor)
            if st != 200:
                break
            posts = own_posts(data.get('feed', []))
            new = [p for p in posts if p['indexedAt'] > newest]
            fresh += new
            cursor = data.get('cursor')
            if len(new) < len(posts) or not cursor:
                break
        if fresh:
            append(path, fresh)
            n += len(fresh)
            s['newest_at'] = max(p['indexedAt'] for p in fresh)
            save_json(os.path.join(OUT, 'state.json'), state)
    return n


def collect(only=None):
    accounts = load_json(os.path.join(OUT, 'accounts.json'), {})
    if not accounts:
        sys.exit('No accounts.json yet; run "discover" first.')
    state = load_json(os.path.join(OUT, 'state.json'), {})
    total = 0
    for key, acc in sorted(accounts.items()):
        if (only and key not in only) or (not only and not acc.get('collect', True)):
            continue
        print(f'{key} ...', flush=True)
        fn = collect_mastodon if acc['platform'] == 'mastodon' else collect_bluesky
        n = fn(key, acc, state)
        total += n
        print(f'  +{n} posts', flush=True)
    print(f'done, {total} new posts')


if __name__ == '__main__':
    sys.stdout.reconfigure(encoding='utf-8', errors='replace')  # Windows consoles default to cp1252
    ap = argparse.ArgumentParser()
    ap.add_argument('cmd', choices=['discover', 'collect'])
    ap.add_argument('--account', action='append', help='collect only this accounts.json key (repeatable)')
    a = ap.parse_args()
    discover() if a.cmd == 'discover' else collect(a.account)
