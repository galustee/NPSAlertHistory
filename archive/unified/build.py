"""Combine every archive source of NPS alert history into one dataset.

Sources (each optional; pass the ones you have):
  --wayback DIR   archive/harvest-out/dataset   (source wayback_alerts_json)
  --arquivo DIR   archive/arquivo/out/dataset   (source arquivo_pt)
  --eot DIR       archive/eot-out               (source end_of_term)
  --bots FILE     archive/bots-out/parks_alerts_bot_posts.jsonl (source parks_alerts_bot)

The three feed archives are copies of the same file, nps.gov/{park}/nps-alerts-{park}.json,
taken at different moments. They are pooled into one time-ordered series of captures per
park, so each source fills the others' gaps and the start and end windows get tighter than
any one source gives alone. Bot posts are presence-only evidence (a post says the alert
existed; silence says nothing) and are matched to feed alerts by park and title.

Output (--out DIR, gzip JSONL, stdlib only) mirrors the era 2 tables of the polled data,
with era = 'archive', so the two can be read side by side. It is a SEPARATE dataset: it is
never written to the database and never mixed into the polled Kaggle release.

  archive_alerts           one row per (park_code, nps_alert_id)
  archive_alert_versions   one row per distinct wording of an alert
  archive_alert_events     appeared / edited / removed / reappeared, each a window
  archive_sightings        per alert version and UTC day: which sources saw it
  archive_captures         the pooled capture series, one row per park and moment
  archive_bot_posts        every bot post with the alert it was matched to
  park_coverage            per park and year: days and weeks with a usable capture
  summary.json             counts, and how many duplicates each step removed

Run from the repo root:
  python -I archive/unified/build.py --wayback ... --arquivo ... --eot ... --bots ... --out ...
"""
import argparse
import collections
import datetime as dt
import gzip
import hashlib
import json
import os
import re
import sys
import urllib.parse

ERA = 'archive'
FEED_SOURCES = ('wayback_alerts_json', 'arquivo_pt', 'end_of_term')
BOT_SOURCE = 'parks_alerts_bot'
# An alert counts as removed only after this many successive non-empty captures
# without it (the Wayback and Arquivo harvesters use the same rule).
ABSENT_TO_END = 2
# A bot post is matched to a feed alert seen within this many days of the post.
BOT_MATCH_DAYS = 120
# A bot post continues a chain of earlier posts (edits of one alert) if its
# title shares this much of its words with the chain's last title...
BOT_SIMILAR = 0.5
# ...and the chain's last post is at most this many days old.
BOT_CHAIN_DAYS = 14
# Posts of the same alert on Mastodon and Bluesky within this many days are one post.
BOT_DUP_DAYS = 3
# Weeks with a capture needed for a park-year to count as near-continuous coverage.
QUALIFY_WEEKS = 45
# Landlog's own polling begins here; archive rows after it overlap the polled data.
COLLECTED_START = '2026-01-03T00:00:00Z'
# The old feed file went permanently empty in late 2025 (NPS moved alerts
# elsewhere). Empty captures after a park's last non-empty one and after this
# date are not evidence of "no alerts" and do not count as coverage.
FEED_RETIRED_AFTER = '2025-09-01T00:00:00Z'


# ---------- helpers ----------

def open_any(path):
    if path.endswith('.gz'):
        return gzip.open(path, 'rt', encoding='utf-8')
    return open(path, encoding='utf-8')


def find(d, name):
    for ext in ('.jsonl', '.jsonl.gz'):
        p = os.path.join(d, name + ext)
        if os.path.exists(p):
            return p
    raise SystemExit(f'missing {name}.jsonl(.gz) in {d}')


def read_jsonl(path):
    with open_any(path) as f:
        for line in f:
            if line.strip():
                yield json.loads(line)


def norm(s):
    """The harvesters' text key normalisation (whitespace-collapsed, lower case)."""
    return ' '.join(str(s or '').split()).lower()


def clean(v):
    s = str(v if v is not None else '')
    if ' ' not in s and re.search(r'%[0-9A-Fa-f]{2}', s):
        s = urllib.parse.unquote(s)
    return ' '.join(s.split())


def text_key(park, title, description):
    """Same as alert_key in archive/harvest.py: identifies one wording of an alert."""
    h = hashlib.sha1(f'{park}\x1f{norm(title)}\x1f{norm(description)}'.encode()).hexdigest()
    return h[:16]


_WS = re.compile('[ \t\u00a0]+')
_NL = re.compile(' *\n *')
# The characters JavaScript's String.prototype.trim() removes.
_JS_TRIM = ' \t\n\v\f\r\u00a0\u1680\u2028\u2029\u202f\u205f\u3000\ufeff' + ''.join(map(chr, range(0x2000, 0x200b)))


def normalize_text(v):
    """Python twin of normalizeText() in lib/alert-hash.ts."""
    s = (v or '').replace('\r\n', '\n').replace('\r', '\n')
    return _NL.sub('\n', _WS.sub(' ', s)).strip(_JS_TRIM)


def content_hash(title, description, category, url):
    """Python twin of contentHash() in lib/alert-hash.ts, so archive and polled
    versions of the same wording can be compared directly."""
    parts = [normalize_text(x) for x in (title, description, category, url)]
    return hashlib.sha256(json.dumps(parts, ensure_ascii=False, separators=(',', ':')).encode()).hexdigest()


def id_norm(nps_id):
    """NPS ids appear as 8-4-4-16 (feed) or 8-4-4-4-12 (API); compare as bare hex."""
    return re.sub(r'[^0-9A-F]', '', (nps_id or '').upper()) or None


def stable_id(*parts):
    return hashlib.sha1('\x1f'.join(parts).encode()).hexdigest()[:16]


def parse_ts(s):
    return dt.datetime.fromisoformat(s.replace('Z', '+00:00')).astimezone(dt.timezone.utc)


def iso(t):
    return t.strftime('%Y-%m-%dT%H:%M:%SZ') if t else None


class Out:
    def __init__(self, d):
        self.d = d
        os.makedirs(d, exist_ok=True)
        self.files, self.counts = {}, collections.Counter()

    def write(self, name, row):
        f = self.files.get(name)
        if f is None:
            f = self.files[name] = gzip.open(os.path.join(self.d, name + '.jsonl.gz.tmp'), 'wt', encoding='utf-8')
        f.write(json.dumps(row, ensure_ascii=False) + '\n')
        self.counts[name] += 1

    def close(self):
        for name, f in self.files.items():
            f.close()
            os.replace(os.path.join(self.d, name + '.jsonl.gz.tmp'), os.path.join(self.d, name + '.jsonl.gz'))


# ---------- load: feed archives ----------

class Capture:
    __slots__ = ('park', 't', 'sources', 'refs', 'alerts', 'empty')

    def __init__(self, park, t):
        self.park, self.t = park, t
        self.sources, self.refs = set(), {}
        self.alerts = {}       # (nps_alert_id, text_key) -> content
        self.empty = True


def content_from_record(park, a, source):
    title = clean(a.get('title'))
    desc = clean(a.get('description'))
    nid = clean(a.get('nps_alert_id') or a.get('alert_id')) or None
    return {
        'nps_alert_id': nid,
        'title': title, 'description': desc,
        'category': clean(a.get('category')) or None,
        'url': clean(a.get('alert_url') or a.get('link_url') or a.get('internal_link') or a.get('url')) or None,
        'nps_start_date': clean(a.get('nps_start_date') or a.get('start_date')) or None,
        'nps_end_date': clean(a.get('nps_end_date') or a.get('end_date')) or None,
        'text_key': text_key(park, title, desc),
        'raw': a.get('raw') or a.get('raw_fields'),
        'first_source': source,
    }


def load_harvester_layout(d, source, caps, stats):
    """Wayback and Arquivo: captures + versions (digest -> alert keys) + alerts (key -> content)."""
    content = {}
    for a in read_jsonl(find(d, 'alerts')):
        if a.get('lang', 'en') != 'en':
            continue
        key = (a['park_code'], a['alert_key'])
        if key not in content:
            content[key] = content_from_record(a['park_code'], a, source)
    versions = {}
    for v in read_jsonl(find(d, 'versions')):
        if v.get('lang', 'en') != 'en':
            continue
        versions[(v['park_code'], v['digest'])] = v['alert_keys']
    n = 0
    for c in read_jsonl(find(d, 'captures')):
        if c.get('lang', 'en') != 'en' or not c.get('usable') or c.get('statuscode') not in ('200', '-'):
            continue
        keys = versions.get((c['park_code'], c['digest']))
        if keys is None:
            continue
        n += 1
        park = c['park_code']
        ref = c.get('replay_url') or (
            f"https://web.archive.org/web/{c['capture_time'].replace('-', '').replace(':', '').replace('T', '').rstrip('Z')}id_/{c['url']}"
            if source == 'wayback_alerts_json' else c.get('url'))
        add_capture(caps, park, c['capture_time'], source, ref,
                    [content[(park, k)] for k in keys if (park, k) in content], stats)
    stats['feed_captures_in'][source] = n


def load_eot(d, caps, stats):
    obs = collections.defaultdict(list)
    for o in read_jsonl(find(d, 'eot_alert_observations')):
        if o.get('lang', 'en') == 'en':
            obs[(o['park_code'], o['captured_at'])].append(content_from_record(o['park_code'], o, 'end_of_term'))
    n = 0
    for c in read_jsonl(find(d, 'eot_captures')):
        if c.get('kind') != 'alerts_feed' or c.get('parse') != 'ok' or c.get('lang', 'en') != 'en':
            continue
        n += 1
        ref = (f"s3://eotarchive/{c['warc_filename']}#offset={c['warc_offset']}&length={c['warc_length']}"
               if c.get('warc_filename') else c.get('url'))
        add_capture(caps, c['park_code'], c['captured_at'], 'end_of_term', ref,
                    obs.get((c['park_code'], c['captured_at']), []), stats)
    stats['feed_captures_in']['end_of_term'] = n


def add_capture(caps, park, t, source, ref, alerts, stats):
    """Pool captures: the same park at the same second is one capture, whichever
    archives hold a copy (the Wayback Machine also serves End of Term crawls)."""
    key = (park, t)
    c = caps.get(key)
    if c is None:
        c = caps[key] = Capture(park, t)
    else:
        stats['duplicate_captures_merged']['cross_source' if source not in c.sources else 'same_source'] += 1
    c.sources.add(source)
    c.refs.setdefault(source, ref)
    for a in alerts:
        if not a['nps_alert_id']:
            a = dict(a, nps_alert_id='archive:' + a['text_key'])
        c.alerts.setdefault((a['nps_alert_id'], a['text_key']), a)
        c.empty = False


# ---------- load: bots ----------

def load_bots(path, stats):
    posts, seen = [], {}
    for r in read_jsonl(path):
        if r.get('parse_status') != 'ok':
            stats['bot_posts_skipped'][r.get('parse_status')] += 1
            continue
        r = dict(r, _t=parse_ts(r['posted_at']), _title=norm(r['alert_title']),
                 _desc=norm(r.get('alert_description'))[:200])
        # Mastodon and Bluesky carry the same alerts: keep the earliest post as
        # the primary and mark the others as duplicates of it.
        dkey = (r['park_code'], r['_title'], r['_desc'])
        prev = seen.get(dkey)
        if prev and abs((r['_t'] - prev['_t']).total_seconds()) <= BOT_DUP_DAYS * 86400:
            r['_dup_of'] = prev
            stats['bot_duplicate_posts'] += 1
        else:
            seen[dkey] = r
            r['_dup_of'] = None
        posts.append(r)
    posts.sort(key=lambda r: r['_t'])
    return posts


_MONTHS = ('january february march april may june july august september october november december '
           'jan feb mar apr jun jul aug sep sept oct nov dec monday tuesday wednesday thursday friday '
           'saturday sunday mon tue tues wed thu thur thurs fri sat sun today tonight tomorrow am pm').split()
_STOP = set(_MONTHS) | {'the', 'and', 'for', 'until', 'from', 'with', 'are', 'will', 'update', 'updated', 'status'}


def skeleton(title):
    """A title's words without dates, times, numbers and filler, so the daily
    rewrites of one alert ("Saturday, April 20, 2024 - Sunny ...") compare equal."""
    words = re.findall(r'[a-z]{3,}', norm(title))
    return frozenset(w for w in words if w not in _STOP)


def head(title):
    """The part of a title before a colon ("Paradise Road Status: Closed"), when it is long enough to name the alert."""
    t = norm(title)
    h = t.split(':', 1)[0].strip() if ':' in t else ''
    return h if len(h) >= 12 and skeleton(h) else ''


def similar(a, b):
    if not a or not b:
        return False
    return len(a & b) / len(a | b) >= BOT_SIMILAR


def match_bots(posts, caps_by_park):
    """Link each primary bot post to an alert.

    The bots post every new alert AND every edit, and parks often retitle an
    alert when they edit it (Grand Canyon puts the date in its title daily), so
    a post is linked, in order of preference, to:
      1. a feed alert of the same park with the same title (or a title prefix:
         the bots truncate) seen within BOT_MATCH_DAYS        -> 'title' / 'title_prefix'
      2. the chain of earlier posts it continues: same park and category, a
         similar title (BOT_SIMILAR word overlap once dates are dropped), and
         the chain's last post within BOT_CHAIN_DAYS          -> 'chain'
      3. a feed alert with a similar title, as in 1            -> 'title_similar'
      4. otherwise a new bot-only alert                         -> 'unmatched'
    A chain carries the alert it was linked to, so later retitled edits of a
    feed alert stay on that alert, and edits of a bot-only alert become its
    versions instead of new alerts.
    """
    index = collections.defaultdict(list)   # (park, norm title) -> [(time, nps_id)]
    for park, caps in caps_by_park.items():
        for c in caps:
            for (nid, _), a in c.alerts.items():
                index[(park, norm(a['title']))].append((c.t, nid))
    titles_by_park = collections.defaultdict(set)
    for park, title in index:
        titles_by_park[park].add(title)
    skel = {k: skeleton(k[1]) for k in index}

    def nearest(p, keys):
        best = None
        for k in keys:
            for t, nid in index[k]:
                gap = abs((parse_ts(t) - p['_t']).total_seconds())
                if gap <= BOT_MATCH_DAYS * 86400 and (best is None or gap < best[0]):
                    best = (gap, nid)
        return best[1] if best else None

    chains = collections.defaultdict(list)   # park -> [chain]
    for p in posts:                           # time order
        if p['_dup_of'] is not None:
            continue
        park, sk = p['park_code'], skeleton(p['alert_title'])
        nid, method = nearest(p, [(park, p['_title'])] if (park, p['_title']) in index else []), 'title'
        if not nid and len(p['_title']) >= 20:
            pref = [(park, t) for t in titles_by_park.get(park, ()) if t.startswith(p['_title']) or p['_title'].startswith(t)]
            nid, method = nearest(p, pref), 'title_prefix'
        chain = None
        live = [c for c in chains[park] if (p['_t'] - c['last']).total_seconds() <= BOT_CHAIN_DAYS * 86400
                and c['category'] == p.get('alert_category')]
        if nid:
            chain = next((c for c in live if c['nid'] == nid), None)
        else:
            hd = head(p['alert_title'])
            chain = max((c for c in live if similar(c['skel'], sk) or c['title'] == p['_title']
                         or (hd and c['head'] == hd)),
                        key=lambda c: c['last'], default=None)
            if chain:
                nid, method = chain['nid'], 'chain'
        if not nid:
            sim = [k for k in titles_by_park.get(park, ()) if similar(skel[(park, k)], sk)]
            nid, method = nearest(p, [(park, k) for k in sim]), 'title_similar'
        if not nid:
            nid, method = 'bot:' + stable_id(park, p['post_id']), 'unmatched'
        if chain is None:
            chain = {'nid': nid, 'category': p.get('alert_category')}
            chains[park].append(chain)
        chain.update(last=p['_t'], skel=sk, title=p['_title'], head=head(p['alert_title']))
        p['_match'] = (nid, method)


# ---------- timeline ----------

def build_park(park, caps, bots, out, stats, coverage):
    """Walk one park's pooled series in time order and emit alerts, versions,
    events and sightings."""
    caps.sort(key=lambda c: c.t)
    last_full = max((c.t for c in caps if not c.empty), default='')
    retired = max(last_full, FEED_RETIRED_AFTER)
    for c in caps:
        dead = c.empty and c.t > retired
        out.write('archive_captures', {
            'park_code': park, 'captured_at': c.t, 'sources': sorted(c.sources), 'refs': c.refs,
            'alert_count': len({nid for nid, _ in c.alerts}), 'used_for_timeline': not c.empty,
            'feed_retired': dead,
        })
        if dead:
            stats['retired_feed_captures'] += 1
            continue
        day = c.t[:10]
        y = day[:4]
        coverage[(park, y)]['days'].add(day)
        coverage[(park, y)]['weeks'].add(dt.date.fromisoformat(day).isocalendar()[1])
        coverage[(park, y)]['sources'].update(c.sources)
    # Merge feed captures (presence and absence) and bot posts (presence only).
    stream = [(c.t, 0, c) for c in caps if not c.empty] + [(iso(b['_t']), 1, b) for b in bots]
    stream.sort(key=lambda x: (x[0], x[1]))

    alerts = {}    # nps_alert_id -> state
    prev_t = None  # last non-empty feed capture
    for t, kind, item in stream:
        if kind == 0:
            present = collections.defaultdict(dict)
            for (nid, tk), a in item.alerts.items():
                present[nid][tk] = a
            for nid, wordings in present.items():
                st = alerts.get(nid)
                if st is None:
                    st = alerts[nid] = new_alert(park, nid)
                # One alert can show two wordings in one capture (rare); take both.
                for tk, a in sorted(wordings.items()):
                    see(st, t, prev_t, a, item.sources)
            for nid, st in alerts.items():
                # Alerts known only from bot posts can't be looked up in the feed
                # (no NPS id), so missing from it says nothing about them.
                if nid not in present and st['open'] and not nid.startswith('bot:'):
                    if st['absent'] == 0:
                        st['first_miss'] = t
                    st['absent'] += 1
                    if st['absent'] >= ABSENT_TO_END:
                        close(st)
            prev_t = t
        else:
            b = item
            nid = b['_match'][0]
            st = alerts.get(nid)
            if st is None:
                st = alerts[nid] = new_alert(park, nid)
            a = None
            if nid.startswith('bot:'):
                # A bot-only alert: each post's wording is a version of it.
                a = {'nps_alert_id': nid, 'title': b['alert_title'], 'description': b.get('alert_description'),
                     'category': b.get('alert_category'), 'url': b.get('alert_url'), 'nps_start_date': None,
                     'nps_end_date': None, 'raw': None, 'first_source': BOT_SOURCE,
                     'text_key': text_key(park, b['alert_title'], b.get('alert_description'))}
            see(st, t, prev_t, a, {BOT_SOURCE}, bot=b)
    for st in alerts.values():
        emit_alert(st, out, stats)


def new_alert(park, nid):
    return {'park': park, 'nid': nid, 'open': False, 'absent': 0, 'first_miss': None,
            'versions': {}, 'order': [], 'current': None, 'events': [], 'last_seen': None,
            'first_seen': None, 'sightings': collections.defaultdict(lambda: {'sources': set(), 'n': 0,
                                                                                 'first': None, 'last': None}),
            'bots': [], 'issued': [], 'gaps': [], 'sources': set(), 'removed': False}


def see(st, t, prev_t, a, sources, bot=None):
    """Record that the alert was present at t (in wording a, or unknown wording for a matched bot post)."""
    if st['last_seen'] and t > st['last_seen'] and not bot:
        st['gaps'].append((parse_ts(t) - parse_ts(st['last_seen'])).total_seconds() / 86400)
    if bot:
        st['bots'].append(bot)
        if bot.get('issued_at') and str(bot['issued_at']).endswith('Z'):
            st['issued'].append(bot['issued_at'])
    st['sources'] |= sources
    if a is not None:
        v = st['versions'].get(a['text_key'])
        if v is None:
            v = st['versions'][a['text_key']] = {'a': a, 'first': t, 'last': t, 'n': 0, 'sources': set()}
            st['order'].append(a['text_key'])
        if st['open'] and st.get('wording_unknown'):
            # The alert (re)appeared on a bot post, whose wording is not the
            # feed's. The first wording seen afterwards is the one it came back
            # with, not an edit.
            ev = st['events'][st['open_event']]
            st['events'][st['open_event']] = ev[:3] + (a['text_key'],) + ev[4:]
            st['current'] = a['text_key']
            st['wording_unknown'] = False
        # A change of wording while the alert is up is an edit (also a change
        # back to an earlier wording). It happened after the old wording was
        # last seen, and after the alert last came back.
        if st['open'] and st['current'] not in (None, a['text_key']):
            nb = max(st['versions'][st['current']]['last'], st['events'][st['open_event']][1])
            st['events'].append(('edited', t, nb, a['text_key'], sources))
        v['last'] = max(v['last'], t)
        v['n'] += 1
        v['sources'] |= sources
        tk = a['text_key']
    else:
        # A matched bot post: the alert's feed wording at this moment is unknown
        # unless it was already up.
        tk = st['current'] if st['open'] else None
    if not st['open']:
        if st['first_seen'] is None:
            nb = prev_t
            if bot and bot.get('issued_at') and str(bot['issued_at']).endswith('Z') and bot['issued_at'] <= t:
                nb = max(nb or '', bot['issued_at']) or None
            st['events'].append(('appeared', t, nb, tk, sources))
            st['first_seen'] = t
        else:
            st['events'].append(('reappeared', t, max(st['last_seen'], prev_t or ''), tk, sources))
        st['open'] = True
        st['open_event'] = len(st['events']) - 1
        st['wording_unknown'] = tk is None or a is None
    st['absent'] = 0
    st['first_miss'] = None
    if tk is not None:
        st['current'] = tk
    st['last_seen'] = max(st['last_seen'] or t, t)
    s = st['sightings'][(tk, t[:10])]
    s['sources'] |= sources
    s['n'] += 1
    s['first'] = min(s['first'] or t, t)
    s['last'] = max(s['last'] or t, t)


def close(st):
    st['events'].append(('removed', st['first_miss'], st['last_seen'], st['current'], {'feed'}))
    st['open'] = False
    st['absent'] = 0
    st['removed'] = True


def emit_alert(st, out, stats):
    park, nid = st['park'], st['nid']
    if not st['order']:
        # Only matched bot posts and no wording: cannot happen (a match needs a
        # feed sighting), but guard anyway.
        return
    aid = stable_id(park, nid)
    seq = {tk: i + 1 for i, tk in enumerate(st['order'])}
    for tk in st['order']:
        v = st['versions'][tk]
        a = v['a']
        out.write('archive_alert_versions', {
            'archive_alert_id': aid, 'park_code': park, 'nps_alert_id': nid, 'seq': seq[tk],
            'content_hash': content_hash(a['title'], a['description'], a['category'], a['url']),
            'text_key': tk, 'title': a['title'], 'description': a['description'],
            'category': a['category'], 'url': a['url'],
            'nps_start_date': a['nps_start_date'], 'nps_end_date': a['nps_end_date'],
            'first_seen_at': v['first'], 'last_seen_at': v['last'], 'sighting_count': v['n'],
            'sources': sorted(v['sources']), 'first_source': a['first_source'], 'raw': a['raw'], 'era': ERA,
        })
    first_ev = st['events'][0]
    removed = [e for e in st['events'] if e[0] == 'removed']
    last_removed = removed[-1] if removed and not st['open'] else None
    for typ, t, nb, tk, sources in st['events']:
        out.write('archive_alert_events', {
            'archive_alert_id': aid, 'park_code': park, 'nps_alert_id': nid, 'type': typ,
            'occurred_at': t, 'not_before': nb or None, 'version_seq': seq.get(tk),
            'evidence_sources': sorted(sources), 'era': ERA,
        })
        stats['events'][typ] += 1
    for (tk, day), s in sorted(st['sightings'].items(), key=lambda x: (x[0][1], seq.get(x[0][0], 0))):
        out.write('archive_sightings', {
            'archive_alert_id': aid, 'park_code': park, 'nps_alert_id': nid, 'version_seq': seq.get(tk),
            'day': day, 'first_at': s['first'], 'last_at': s['last'], 'count': s['n'],
            'sources': sorted(s['sources']),
        })
    bot_only = nid.startswith('bot:')
    synthetic = bot_only or nid.startswith('archive:')
    out.write('archive_alerts', {
        'archive_alert_id': aid, 'park_code': park, 'nps_alert_id': None if synthetic else nid,
        'nps_alert_id_norm': None if synthetic else id_norm(nid), 'synthetic_id': nid if synthetic else None,
        'first_seen_at': st['first_seen'], 'last_seen_at': st['last_seen'],
        # The alert started in (start_not_before, first_seen_at]; null = unknown.
        'start_not_before': first_ev[2] or None,
        'start_censored': not first_ev[2],
        # Ended in (last_seen_at, removed_at] when end_observed.
        'removed_at': last_removed[1] if last_removed else None,
        'end_observed': bool(last_removed),
        'nps_issued_at': min(st['issued']) if st['issued'] else None,
        'version_count': len(st['order']),
        'sighting_count': sum(v['n'] for v in st['versions'].values()) + (len(st['bots']) if not bot_only else 0),
        'max_gap_days': round(max(st['gaps']), 2) if st['gaps'] else None,
        'sources': sorted(st['sources']), 'source_count': len(st['sources']),
        'bot_post_count': len(st['bots']),
        'evidence': 'bot_only' if bot_only else 'feed',
        'overlaps_collected_period': (st['last_seen'] or '') >= COLLECTED_START,
        'era': ERA,
    })
    stats['alerts'] += 1
    stats['alerts_by_evidence']['bot_only' if bot_only else 'feed'] += 1
    stats['alerts_by_source_count'][len(st['sources'])] += 1
    for s in st['sources']:
        stats['alerts_with_source'][s] += 1
    stats['versions'] += len(st['order'])
    st['aid'] = aid


# ---------- main ----------

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--wayback')
    ap.add_argument('--arquivo')
    ap.add_argument('--eot')
    ap.add_argument('--bots')
    ap.add_argument('--out', required=True)
    args = ap.parse_args()

    stats = {'feed_captures_in': {}, 'duplicate_captures_merged': collections.Counter(), 'retired_feed_captures': 0, 'bot_posts_skipped': collections.Counter(),
             'bot_duplicate_posts': 0, 'events': collections.Counter(), 'alerts': 0, 'versions': 0,
             'alerts_by_evidence': collections.Counter(), 'alerts_by_source_count': collections.Counter(),
             'alerts_with_source': collections.Counter()}
    caps = {}
    if args.wayback:
        load_harvester_layout(args.wayback, 'wayback_alerts_json', caps, stats)
    if args.arquivo:
        load_harvester_layout(args.arquivo, 'arquivo_pt', caps, stats)
    if args.eot:
        load_eot(args.eot, caps, stats)
    print(f'loaded {len(caps)} pooled captures', flush=True)

    by_park = collections.defaultdict(list)
    for c in caps.values():
        by_park[c.park].append(c)
    posts = load_bots(args.bots, stats) if args.bots else []
    match_bots(posts, by_park)
    bots_by_park = collections.defaultdict(list)
    for p in posts:
        if p['_dup_of'] is None:
            bots_by_park[p['park_code']].append(p)

    out = Out(args.out)
    coverage = collections.defaultdict(lambda: {'days': set(), 'weeks': set(), 'sources': set()})
    parks = sorted(set(by_park) | set(bots_by_park))
    for park in parks:
        build_park(park, by_park.get(park, []), bots_by_park.get(park, []), out, stats, coverage)

    # Bot posts, with the alert each was matched to (duplicates point at their primary).
    for p in posts:
        prim = p['_dup_of'] or p
        m = prim.get('_match')
        nid = m[0]
        out.write('archive_bot_posts', {
            'archive_alert_id': stable_id(prim['park_code'], nid), 'park_code': p['park_code'],
            'platform': p['platform'], 'account': p['account'], 'post_id': p['post_id'], 'post_url': p['post_url'],
            'posted_at': p['posted_at'], 'issued_at': p.get('issued_at'),
            'issued_time_is_midnight': p.get('issued_time_is_midnight'),
            'alert_category': p.get('alert_category'), 'alert_title': p['alert_title'],
            'alert_description': p.get('alert_description'), 'alert_url': p.get('alert_url'),
            'duplicate_of_post_id': p['_dup_of']['post_id'] if p['_dup_of'] else None,
            'match': m[1] if not p['_dup_of'] else 'duplicate',
            'source': BOT_SOURCE,
        })
        stats.setdefault('bot_match', collections.Counter())[
            'duplicate' if p['_dup_of'] else m[1]] += 1

    qualifying = 0
    for (park, y), c in sorted(coverage.items()):
        q = len(c['weeks']) >= QUALIFY_WEEKS
        qualifying += q
        out.write('park_coverage', {'park_code': park, 'year': int(y), 'capture_days': len(c['days']),
                                    'weeks_with_capture': len(c['weeks']), 'near_continuous': q,
                                    'sources': sorted(c['sources'])})
    out.close()

    years = collections.Counter(c.t[:4] for c in caps.values())
    stats.update(pooled_captures=len(caps), parks=len(parks), park_years=len(coverage),
                 near_continuous_park_years=qualifying, captures_by_year=dict(sorted(years.items())),
                 rows=dict(out.counts), built_at=iso(dt.datetime.now(dt.timezone.utc)),
                 rules={'absent_to_end': ABSENT_TO_END, 'bot_match_days': BOT_MATCH_DAYS,
                        'bot_similar': BOT_SIMILAR, 'bot_chain_days': BOT_CHAIN_DAYS,
                        'bot_dup_days': BOT_DUP_DAYS, 'qualify_weeks': QUALIFY_WEEKS,
                        'collected_start': COLLECTED_START},
                 inputs={k: v for k, v in vars(args).items() if k != 'out' and v})
    with open(os.path.join(args.out, 'summary.json'), 'w', encoding='utf-8') as f:
        json.dump(stats, f, indent=1, default=lambda o: dict(o) if isinstance(o, collections.Counter) else str(o))
    print(json.dumps({k: stats[k] for k in ('pooled_captures', 'parks', 'alerts', 'versions', 'events',
                                            'duplicate_captures_merged', 'near_continuous_park_years')},
                     default=dict, indent=1))


if __name__ == '__main__':
    sys.stdout.reconfigure(encoding='utf-8', errors='replace')
    main()
