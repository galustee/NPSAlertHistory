"""Write the Kaggle metadata for the archive dataset from the Hugging Face card.

README.md (Hugging Face card, YAML header + Markdown) is the one source of truth
for the prose. This script copies its body into Kaggle's dataset-metadata.json
`description`, adds per-file schemas, and fills row counts from the build's
summary.json when given.

  python -I archive/unified/cards/build_cards.py [--summary <unified-out>/summary.json] [--out DIR]

Writes DIR/dataset-metadata.json (default: next to this script). Nothing is published.
"""
import argparse
import json
import os
import re

HERE = os.path.dirname(os.path.abspath(__file__))

S, N, B, D = 'string', 'numeric', 'boolean', 'datetime'
ALERT_KEYS = [
    ('archive_alert_id', S, 'Key of this dataset (16 hex characters, stable across builds)'),
    ('park_code', S, 'NPS unit code, such as yose'),
    ('nps_alert_id', S, "NPS's alert id as written in the feed; null for synthetic ids"),
]
SCHEMA = {
    'archive_alerts': ('One row per alert', ALERT_KEYS + [
        ('nps_alert_id_norm', S, 'The id as bare upper-case hex, for joining to the polled dataset'),
        ('synthetic_id', S, 'bot:... for bot-only alerts, archive:... for feed alerts with no id'),
        ('first_seen_at', D, 'First capture or post that showed the alert (UTC)'),
        ('last_seen_at', D, 'Last capture or post that showed it (UTC)'),
        ('start_not_before', D, 'The alert started after this; null when unknown'),
        ('start_censored', B, 'True when the start is unknown (no earlier capture)'),
        ('removed_at', D, 'First capture without the alert, when end_observed'),
        ('end_observed', B, 'True when the archive saw the alert go'),
        ('nps_issued_at', D, 'Earliest Issued time from a bot post'),
        ('version_count', N, 'Number of wordings'),
        ('sighting_count', N, 'Captures and posts that showed it'),
        ('max_gap_days', N, 'Longest stretch between two sightings, in days'),
        ('sources', S, 'JSON list of source tags backing the alert'),
        ('source_count', N, 'Number of sources'),
        ('bot_post_count', N, 'Bot posts linked to the alert'),
        ('evidence', S, 'feed or bot_only'),
        ('overlaps_collected_period', B, 'Last seen on or after 2026-01-03, when polling began'),
        ('era', S, 'Always archive'),
    ]),
    'archive_alert_versions': ('One row per distinct wording of an alert', ALERT_KEYS + [
        ('seq', N, '1 for the first wording seen, then 2, 3 ...'),
        ('content_hash', S, "SHA-256 of the normalised wording, same as the polled dataset's"),
        ('text_key', S, 'Short hash of park, title and description'),
        ('title', S, 'Alert title as published'),
        ('description', S, 'Alert text, plain text'),
        ('category', S, 'Park Closure, Information, Caution or Danger'),
        ('url', S, 'Link NPS attached to the alert'),
        ('nps_start_date', S, 'Start date from the feed record, when present'),
        ('nps_end_date', S, 'End date from the feed record, when present'),
        ('first_seen_at', D, 'First sighting of this wording (UTC)'),
        ('last_seen_at', D, 'Last sighting of this wording (UTC)'),
        ('sighting_count', N, 'Sightings of this wording'),
        ('sources', S, 'JSON list of sources that saw this wording'),
        ('first_source', S, 'Source of the first sighting'),
        ('raw', S, 'Original feed record as archived (JSON object); null for bot wordings'),
        ('era', S, 'Always archive'),
    ]),
    'archive_alert_events': ('Appeared, edited, removed and reappeared events, each a time window', ALERT_KEYS + [
        ('type', S, 'appeared, edited, removed or reappeared'),
        ('occurred_at', D, 'Capture or post that showed the change (UTC)'),
        ('not_before', D, 'The change happened after this; null when unknown'),
        ('version_seq', N, 'Wording after the change'),
        ('evidence_sources', S, 'JSON list of sources behind the event'),
        ('era', S, 'Always archive'),
    ]),
    'archive_sightings': ('One row per alert version and UTC day it was seen', ALERT_KEYS + [
        ('version_seq', N, 'Wording seen; null when only a bot post saw the alert'),
        ('day', S, 'UTC date'),
        ('first_at', D, 'First sighting that day'),
        ('last_at', D, 'Last sighting that day'),
        ('count', N, 'Sightings that day'),
        ('sources', S, 'JSON list of sources'),
    ]),
    'archive_captures': ('One row per pooled archive copy of a park alert file', [
        ('park_code', S, 'NPS unit code'),
        ('captured_at', D, 'When the archive copied the file (UTC)'),
        ('sources', S, 'JSON list of archives holding this copy'),
        ('refs', S, 'JSON object: source tag to archived copy URL or record'),
        ('alert_count', N, 'Alerts in the copy'),
        ('used_for_timeline', B, 'False for empty copies'),
        ('feed_retired', B, 'Empty copy after the feed went dead in late 2025'),
    ]),
    'archive_bot_posts': ('One row per Parks Alerts bot post', [
        ('archive_alert_id', S, 'Alert the post was linked to'),
        ('park_code', S, 'NPS unit code'),
        ('platform', S, 'mastodon or bluesky'),
        ('account', S, 'Bot account'),
        ('post_id', S, 'Platform post id'),
        ('post_url', S, 'Link to the post'),
        ('posted_at', D, 'When the bot posted (UTC)'),
        ('issued_at', D, 'Issued time the post quoted'),
        ('issued_time_is_midnight', B, 'True when Issued was date-only (from about Sep 2025)'),
        ('alert_category', S, 'Category in the post'),
        ('alert_title', S, 'Title in the post (may be truncated)'),
        ('alert_description', S, 'Description in the post'),
        ('alert_url', S, 'Link in the post'),
        ('duplicate_of_post_id', S, 'Primary post when this is a cross-platform duplicate'),
        ('match', S, 'title, title_prefix, title_similar, chain, unmatched or duplicate'),
        ('source', S, 'Always parks_alerts_bot'),
    ]),
    'park_coverage': ('One row per park and year with any capture', [
        ('park_code', S, 'NPS unit code'),
        ('year', N, 'Calendar year'),
        ('capture_days', N, 'Days with a usable capture'),
        ('weeks_with_capture', N, 'ISO weeks with a usable capture'),
        ('near_continuous', B, '45 or more weeks covered: fit for day-level claims'),
        ('sources', S, 'JSON list of sources'),
    ]),
}


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--summary')
    ap.add_argument('--out', default=HERE)
    args = ap.parse_args()

    with open(os.path.join(HERE, 'README.md'), encoding='utf-8') as f:
        card = f.read()
    body = re.sub(r'\A---\n.*?\n---\n', '', card, flags=re.S).strip()
    rows = {}
    if args.summary:
        with open(args.summary, encoding='utf-8') as f:
            rows = json.load(f).get('rows', {})

    resources = []
    for name, (desc, fields) in SCHEMA.items():
        if name in rows:
            desc += f' ({rows[name]:,} rows)'
        resources.append({
            'path': f'{name}.jsonl.gz',
            'description': desc,
            'schema': {'fields': [{'name': n, 'type': t, 'description': d} for n, t, d in fields]},
        })
    resources.append({'path': 'summary.json', 'description': 'Build time, inputs, rules and counts'})

    meta = {
        'title': 'NPS Park Alerts from Web Archives 2016-2026',
        'id': 'KAGGLE_USERNAME/nps-alert-history-archive',
        'subtitle': 'Closures and cautions at 474 U.S. park units, rebuilt from web archives',
        'description': body,
        'isPrivate': True,
        # Licence not decided: "other" points readers to the Licence section.
        'licenses': [{'name': 'other'}],
        'keywords': ['united states', 'government', 'travel', 'text data', 'time series', 'tabular'],
        'expectedUpdateFrequency': 'not specified',
        'userSpecifiedSources': (
            'Internet Archive Wayback Machine ([web.archive.org](https://web.archive.org)), '
            '[Arquivo.pt](https://arquivo.pt), [End of Term Web Archive](https://eotarchive.org) '
            'copies of nps.gov/{park}/nps-alerts-{park}.json, and Parks Alerts bot posts by Jon Sagara '
            'on Mastodon and Bluesky. Alert text: U.S. National Park Service.'),
        'resources': resources,
    }
    assert 6 <= len(meta['title']) <= 50, len(meta['title'])
    assert 20 <= len(meta['subtitle']) <= 80, len(meta['subtitle'])
    os.makedirs(args.out, exist_ok=True)
    with open(os.path.join(args.out, 'dataset-metadata.json'), 'w', encoding='utf-8') as f:
        json.dump(meta, f, indent=2, ensure_ascii=False)
        f.write('\n')
    print('wrote', os.path.join(args.out, 'dataset-metadata.json'))


if __name__ == '__main__':
    main()
