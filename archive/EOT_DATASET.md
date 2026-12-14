# End of Term archive: NPS alert feed captures

Source: the End of Term (EOT) Web Archive, public domain (CC0), read from its
public S3 bucket `eotarchive` with byte-range requests. No Wayback, no
credentials. Built by `archive/eot_harvest.py` (`index`, `fetch`, `parse`).

This is a **separate dataset** from the polled data. Every row has
`source = "end_of_term"`. Nothing here is written to the database.

## What the archive holds (run of 2026-12-14)

| Crawl | Feed captures (200) | Parks | Dates | Park-days | Alert rows |
|---|---|---|---|---|---|
| EOT-2016 | 305 | 215 | 2016-11-09 to 2017-02-20 | 303 | 415 |
| EOT-2020 | 28 | 28 | 2020-12-18 to 2020-12-20 | 28 | 124 |
| EOT-2024 | 1,780 | 242 | 2024-10-01 to 2025-03-27 (mostly Jan-Feb 2025) | 504 | 4,840 |

Totals: 2,113 feed captures from 333 parks, 5,379 alert observations, 1,215
distinct alert ids, 1,296 distinct alert versions. Most parks were captured
1 to 5 days per crawl, so this is snapshot evidence, not a daily series.
No Spanish (`/es/`) feed copies exist in EOT.

`planyourvisit/conditions.htm`: 8,623 captures indexed. Only the 70 EOT-2016
pages are parsed (29 carry server-rendered alert text); from 2020 on the page
loads alerts with JavaScript, so its HTML has none and it is not fetched.

## Files (in `archive/eot-out/`, gzip JSONL)

- `captures_index.jsonl.gz`: every matching CDX row (all statuses).
- `eot_captures.jsonl.gz`: one row per capture. `crawl`, `kind`
  (`alerts_feed` / `conditions_page`), `captured_at` (UTC, from the WARC),
  `park_code`, `lang`, `url`, `http_status`, `payload_digest`,
  `warc_filename`/`warc_offset`/`warc_length` (to re-fetch the record),
  `http_last_modified` (when nps.gov last rebuilt the feed), `parse`,
  `alert_count` (0 = park had no alerts at that moment).
- `eot_alert_observations.jsonl.gz`: one row per alert per capture. Capture
  fields plus `position`, `alert_id` (NPS `FIC_unique_id`), `title`,
  `description`, `category`, `internal_link`, `link_url`, `start_date`,
  `end_date`, `timezone`, `road_closure` (2024+ only), `shown_in_chooser`
  (2016 format only), `content_hash`, and `raw_fields` (all original fields;
  the 2016 format's URL encoding is decoded).
- `eot_alert_versions.jsonl.gz`: distinct (park, alert_id, content) with
  `first_seen`, `last_seen`, `seen_at[]`, `capture_count`, `crawls`.
- `eot_conditions_pages.jsonl.gz`: alert text blocks from 2016 pages.
- `summary.json`: counts by crawl and month.
- `raw/`: the original WARC records (gzip), named by payload digest.

## Caveats

- `first_seen`/`last_seen` bound only what the crawler saw; real start and
  end dates fall outside them.
- `start_date`/`end_date` are mostly empty in the feed.
- Feed format changed between 2016 (`CHOOSERDATA`/`CEDATA`, URL-encoded) and
  2020+ (plain list).
