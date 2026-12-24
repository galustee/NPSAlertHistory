"""Find alert markup in an archived nps.gov page (used by the probe)."""
import re
from html.parser import HTMLParser

ALERTISH = re.compile(r'alert', re.I)
URLISH = re.compile(r'''["'(]((?:https?:)?/[^"'()\s<>]*(?:alert|rss|feed|\.json|\.xml)[^"'()\s<>]*)''', re.I)
VOID = {'area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'source', 'track', 'wbr'}


class _AlertText(HTMLParser):
    """Collects text inside elements whose class or id mentions 'alert'."""

    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.stack = []          # per open element: True if it starts an alert block
        self.depth = 0           # how many alert blocks are open
        self.blocks = []
        self.classes = {}
        self.in_script = False

    def handle_starttag(self, tag, attrs):
        a = dict(attrs)
        if tag in ('script', 'style'):
            self.in_script = True
        if tag in VOID:
            return
        cls = (a.get('class') or '') + ' ' + (a.get('id') or '')
        hit = bool(ALERTISH.search(cls))
        if hit:
            key = f'{tag}.{cls.strip()}'
            self.classes[key] = self.classes.get(key, 0) + 1
            if self.depth == 0:
                self.blocks.append([])
            self.depth += 1
        self.stack.append(hit)

    def handle_endtag(self, tag):
        if tag in ('script', 'style'):
            self.in_script = False
        if tag in VOID or not self.stack:
            return
        if self.stack.pop():
            self.depth -= 1

    def handle_data(self, data):
        if self.depth and not self.in_script and data.strip():
            self.blocks[-1].append(' '.join(data.split()))


def analyze(html: str) -> dict:
    p = _AlertText()
    try:
        p.feed(html)
    except Exception as e:  # malformed archive pages
        return {'parse_error': str(e)}
    blocks = [' | '.join(b)[:600] for b in p.blocks if b]
    urls = sorted({m.group(1) for m in URLISH.finditer(html)})
    title = re.search(r'<title>(.*?)</title>', html, re.S | re.I)
    return {
        'title': ' '.join(title.group(1).split()) if title else None,
        'bytes': len(html),
        'alert_classes': dict(sorted(p.classes.items(), key=lambda kv: -kv[1])[:15]),
        'alert_text_blocks': blocks[:8],
        'alert_text_chars': sum(len(b) for b in blocks),
        'phrases': {k: html.count(k) for k in (
            'Alerts In Effect', 'Alerts in Effect', 'Park Closure', 'Caution', 'Danger',
            'No alerts in effect', 'There are no alerts', 'alertsApi', 'developer.nps.gov')},
        'alert_or_feed_urls': urls[:40],
    }
