"""Small polite HTTP client for the archive backfill (stdlib only).

Wayback requests are spaced at least WAYBACK_INTERVAL seconds apart (1 per
second or slower), with exponential backoff on 429/5xx. The User-Agent is
generic and carries no personal contact details.
"""
import gzip
import json
import time
import urllib.error
import urllib.request

USER_AGENT = 'LandlogArchiveBackfill/0.1 (+https://landlog.io)'
WAYBACK_INTERVAL = 1.5
_last = {}


def _throttle(host, interval):
    wait = _last.get(host, 0) + interval - time.monotonic()
    if wait > 0:
        time.sleep(wait)
    _last[host] = time.monotonic()


def get(url, headers=None, interval=None, retries=5, timeout=60):
    """GET a URL; returns (status, bytes). Retries 429/5xx and network errors."""
    host = url.split('/')[2]
    if interval is None:
        interval = WAYBACK_INTERVAL if 'archive.org' in host else 0.5
    h = {'User-Agent': USER_AGENT, 'Accept-Encoding': 'gzip'}
    h.update(headers or {})
    delay = 5
    for attempt in range(retries + 1):
        _throttle(host, interval)
        try:
            req = urllib.request.Request(url, headers=h)
            with urllib.request.urlopen(req, timeout=timeout) as r:
                body = r.read()
                if r.headers.get('Content-Encoding') == 'gzip':
                    body = gzip.decompress(body)
                return r.status, body
        except urllib.error.HTTPError as e:
            if e.code in (429, 500, 502, 503, 504) and attempt < retries:
                ra = e.headers.get('Retry-After')
                time.sleep(int(ra) if ra and ra.isdigit() else delay)
                delay = min(delay * 2, 300)
                continue
            return e.code, e.read() if e.fp else b''
        except (urllib.error.URLError, TimeoutError, ConnectionError) as e:
            if attempt < retries:
                time.sleep(delay)
                delay = min(delay * 2, 300)
                continue
            raise
    return 0, b''


def get_json(url, **kw):
    status, body = get(url, **kw)
    if status != 200 or not body.strip():
        return status, None
    try:
        data = json.loads(body)
        # A CDXJ answer with exactly one record parses as a single object.
        return status, [data] if isinstance(data, dict) and 'urlkey' in data else data
    except ValueError:
        # CDXJ (Common Crawl) returns one JSON object per line.
        return status, [json.loads(l) for l in body.decode().splitlines() if l.strip()]
