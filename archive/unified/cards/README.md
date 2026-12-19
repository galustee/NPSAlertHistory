---
# Hugging Face dataset card. DRAFT: do not publish until the licence section is settled.
pretty_name: NPS Park Alerts from Web Archives (2016-2026)
language:
- en
# Licence not decided yet: see "Licence" below. "other" keeps the Hub from implying one.
license: other
license_name: unresolved-mixed-sources
license_link: LICENSE.md
annotations_creators:
- no-annotation
language_creators:
- found
multilinguality:
- monolingual
size_categories:
- 1M<n<10M
source_datasets:
- original
task_categories:
- text-classification
- time-series-forecasting
tags:
- national-parks
- national-park-service
- government
- web-archive
- wayback-machine
- alerts
- closures
- tabular
- time-series
configs:
- config_name: alerts
  default: true
  data_files:
  - split: train
    path: data/archive_alerts.jsonl.gz
- config_name: alert_versions
  data_files:
  - split: train
    path: data/archive_alert_versions.jsonl.gz
- config_name: alert_events
  data_files:
  - split: train
    path: data/archive_alert_events.jsonl.gz
- config_name: sightings
  data_files:
  - split: train
    path: data/archive_sightings.jsonl.gz
- config_name: captures
  data_files:
  - split: train
    path: data/archive_captures.jsonl.gz
- config_name: bot_posts
  data_files:
  - split: train
    path: data/archive_bot_posts.jsonl.gz
- config_name: park_coverage
  data_files:
  - split: train
    path: data/park_coverage.jsonl.gz
---

# NPS Park Alerts from Web Archives (2016-2026)

Closures, cautions, dangers and general notices that U.S. National Park Service
(NPS) units posted on nps.gov, **rebuilt from web archive copies** of the alert
file each park page loaded, plus posts by the Parks Alerts social media bots.

NPS shows only the alerts that are live right now and keeps no public history.
This dataset recovers what it can of the years before
[Landlog](https://landlog.io) began polling the NPS API on January 3, 2026.

| | |
| --- | --- |
| Alerts | **17,338** (15,514 from archived feed copies, 1,824 known only from bot posts) |
| Wordings (versions) | 32,476 |
| Change events | 50,391 (17,338 appeared, 13,484 edited, 16,681 removed, 2,888 reappeared) |
| Parks | 474 with archive captures, 449 with at least one alert |
| Period | Nov 2015 to Dec 2026 (feed copies end in late 2025; bot posts run Jan 2024 onward) |
| Archived copies | 1,064,673 pooled captures of the alert file |
| Built | 2026-12-19 from `archive/unified/build.py` |

> **This is an archive reconstruction, not a log.** Archives copied each park's
> alert file at irregular moments: daily for a few big parks, weekly or monthly
> for most, rarely for small ones. Start and end times are **windows**, often
> weeks wide, and the archive misses roughly 35 to 65% of all alerts in a
> typical year (see [Completeness](#completeness)). Only 115 park-years have
> near-continuous coverage. Read [How to read the times](#how-to-read-the-times)
> before doing any duration or count analysis.

## Companion dataset

This is the **archive** dataset (`era = 'archive'`). Landlog's **polled**
dataset, *U.S. National Park Service Alert History*, covers January 3, 2026 on,
from the NPS API every 15 minutes. The two are published separately on purpose
and are never merged: polled data is a complete record, archive data is a
sample. They share column names and the same `content_hash`, so you can read
them side by side (see [Joining to the polled dataset](#joining-to-the-polled-dataset)).

## Sources

| `source` tag | What it is | Years | Alerts it backs |
| --- | --- | --- | --- |
| `wayback_alerts_json` | Internet Archive [Wayback Machine](https://web.archive.org) copies of `nps.gov/{park}/nps-alerts-{park}.json` | Nov 2015 to late 2025 | 15,397 |
| `arquivo_pt` | [Arquivo.pt](https://arquivo.pt) (Portuguese web archive) copies of the same file | 2016 to 2021 | 1,654 |
| `end_of_term` | [End of Term Web Archive](https://eotarchive.org) copies of the same file | 2016-17, Dec 2020, Oct 2024 to Mar 2025 | 1,217 |
| `parks_alerts_bot` | Posts by the Parks Alerts bots by Jon Sagara on Mastodon (`@NatlParksAlerts_Parks`, `@NatlParksAlerts_Monuments`) and Bluesky (`*.parksalerts.com`) | Jan 2024 to Dec 2026 | 3,170 |

An alert can have several sources: 13,660 have one, 3,279 two, 376 three and
23 all four. Every row lists its sources.

The feed file was the JSON that each nps.gov park page fetched to show its
alert banner. NPS stopped filling it in late 2025 (it has been empty since),
so feed-based coverage ends there. The bot posts carry on into 2026.

## Collection method

1. **Harvest.** Every archived copy of each park's alert file was listed
   through each archive's index (Wayback CDX, Arquivo.pt's API, End of Term's
   public S3 indexes) and downloaded at one request per second or less. Bot
   posts were read through the public Mastodon and Bluesky APIs. Code:
   [`archive/`](https://github.com/galustee/NPSAlertHistory/tree/main/archive).
2. **Pool.** The three feed archives copied the same file, so their copies are
   merged into one time-ordered series per park. Copies of the same park at the
   same second are one capture (20,582 duplicates merged, 2,589 of them held by
   two archives).
3. **Track.** Walking each park's series in time order: an alert is one
   `(park_code, nps_alert_id)`; each distinct title and description is a
   version; a wording change while the alert is up is an `edited` event.
4. **Removal.** An alert is `removed` after two successive non-empty captures
   without it, dated to the first of them. Empty captures are not taken as
   evidence of removal, because big parks have bursts of empty copies.
5. **Retired feed.** Empty captures after a park's last non-empty one, and
   after September 1, 2025, are flagged `feed_retired` (27,398 captures) and
   count neither as coverage nor as "no alerts".
6. **Bot posts are presence only.** A post proves an alert was up when it was
   posted; no post proves nothing. The bots post new alerts and edits, so posts
   are chained (same park and category, at most 14 days apart, matching titles
   once dates and numbers are dropped). A chain is attached to a feed alert with
   the same or similar title seen within 120 days, or else becomes a `bot_only`
   alert with a `synthetic_id`. Mastodon and Bluesky posts of the same alert
   within 3 days count once.

No text was edited, translated or labelled by hand. All rules are constants at
the top of `build.py` and are recorded in `summary.json`.

## Files and schema

Gzip-compressed JSON Lines, UTF-8, one object per line. Times are UTC ISO 8601
(`...Z`). Lists are JSON arrays.

| File | One row per | Rows |
| --- | --- | --- |
| `archive_alerts` | alert | 17,338 |
| `archive_alert_versions` | distinct wording of an alert | 32,476 |
| `archive_alert_events` | appeared, edited, removed or reappeared event | 50,391 |
| `archive_sightings` | alert version and UTC day it was seen | 321,204 |
| `archive_captures` | pooled archive copy of a park's alert file | 1,064,673 |
| `archive_bot_posts` | bot post | 11,279 |
| `park_coverage` | park and year | 4,734 |
| `summary.json` | build | counts and rules |

Join everything on `archive_alert_id` (16 hex characters, stable across builds
for the same park and alert id) and `park_code` (the four-letter NPS unit code,
such as `yose`).

### `archive_alerts`

| Column | Type | Meaning |
| --- | --- | --- |
| `archive_alert_id` | string | Key of this dataset |
| `park_code` | string | NPS unit code |
| `nps_alert_id` | string, null | NPS's id as written in the feed (null for synthetic ids) |
| `nps_alert_id_norm` | string, null | The id as bare upper-case hex, for joining to the polled dataset |
| `synthetic_id` | string, null | `bot:...` for bot-only alerts, `archive:...` for feed alerts that had no id |
| `first_seen_at` | datetime | First capture or post that showed the alert |
| `last_seen_at` | datetime | Last capture or post that showed it |
| `start_not_before` | datetime, null | The alert started after this (the previous non-empty capture, or the bot's Issued time) |
| `start_censored` | boolean | True when there is no earlier capture, so the start is unknown |
| `removed_at` | datetime, null | First capture without it (when `end_observed`) |
| `end_observed` | boolean | True when the archive saw it go; false means it was still up at the last capture, or the end is unknown |
| `nps_issued_at` | datetime, null | Earliest "Issued" time from a bot post |
| `version_count` | integer | Number of wordings |
| `sighting_count` | integer | Captures and posts that showed it |
| `max_gap_days` | number, null | Longest stretch between two sightings |
| `sources` | list of string | Source tags backing the alert |
| `source_count` | integer | Length of `sources` |
| `bot_post_count` | integer | Bot posts linked to it |
| `evidence` | string | `feed` or `bot_only` |
| `overlaps_collected_period` | boolean | Last seen on or after Jan 3, 2026, when polling began |
| `era` | string | Always `archive` |

### `archive_alert_versions`

| Column | Type | Meaning |
| --- | --- | --- |
| `archive_alert_id`, `park_code`, `nps_alert_id` | string | As above |
| `seq` | integer | 1 for the first wording seen, then 2, 3 ... |
| `content_hash` | string | SHA-256 of the normalised wording, computed exactly as the polled dataset's |
| `text_key` | string | Short hash of park, title and description used to tell wordings apart |
| `title`, `description` | string | Alert text as published (description is plain text) |
| `category` | string, null | `Park Closure`, `Information`, `Caution`, `Danger` (a few null or `Warning`) |
| `url` | string, null | Link NPS attached to the alert |
| `nps_start_date`, `nps_end_date` | string, null | Dates from the feed record when it had them |
| `first_seen_at`, `last_seen_at` | datetime | First and last sighting of this wording |
| `sighting_count` | integer | Sightings of this wording |
| `sources` | list of string | Sources that saw this wording |
| `first_source` | string | Source of the first sighting |
| `raw` | object, null | The original feed record, as archived (null for bot wordings) |
| `era` | string | `archive` |

### `archive_alert_events`

| Column | Type | Meaning |
| --- | --- | --- |
| `archive_alert_id`, `park_code`, `nps_alert_id` | string | As above |
| `type` | string | `appeared`, `edited`, `removed`, `reappeared` |
| `occurred_at` | datetime | The capture or post that showed the change |
| `not_before` | datetime, null | The change happened after this; null when unknown |
| `version_seq` | integer, null | Wording after the change (null when a bot post showed it and the feed wording is unknown) |
| `evidence_sources` | list of string | Sources behind the event |
| `era` | string | `archive` |

### `archive_sightings`

One row per alert version per UTC day it was seen: `archive_alert_id`,
`park_code`, `nps_alert_id`, `version_seq`, `day` (date), `first_at`, `last_at`
(datetime), `count` (integer) and `sources` (list). This is the ground truth of
what the archives show; everything else is inferred from it.

### `archive_captures`

One row per pooled capture: `park_code`, `captured_at`, `sources`, `refs`
(object of source tag to the archived copy's URL or record), `alert_count`,
`used_for_timeline` (false for empty copies) and `feed_retired`. Use it to see
exactly when a park was and wasn't looked at.

### `archive_bot_posts`

One row per post: `archive_alert_id` (the alert it was linked to), `park_code`,
`platform` (`mastodon` or `bluesky`), `account`, `post_id`, `post_url`,
`posted_at`, `issued_at`, `issued_time_is_midnight` (true from about September
2025, when the bots' Issued times became date-only), `alert_category`,
`alert_title`, `alert_description`, `alert_url`, `duplicate_of_post_id`,
`match` (`title`, `title_prefix`, `title_similar`, `chain`, `unmatched` or
`duplicate`) and `source`.

### `park_coverage`

One row per park and year with any capture: `park_code`, `year`,
`capture_days`, `weeks_with_capture`, `near_continuous` (45 or more ISO weeks
with a usable capture) and `sources`.

## How to read the times

- **Every time is a window.** An alert started in `(start_not_before,
  first_seen_at]` and, when `end_observed`, ended in `(last_seen_at,
  removed_at]`. Events have `not_before` and `occurred_at`. Use both ends.
- **Windows are wide.** Median start window by year runs from 10 days (2024) to
  90 days (2018); median end window from 16 to 61 days. Half of all alerts have
  a gap over 31 days between two sightings (`max_gap_days`), so an alert "up"
  across a gap is an inference, not an observation.
- **Day-level claims** are only fit for park-years with
  `park_coverage.near_continuous = true` (115 of 4,734).
  They cluster in 2017, 2020 and 2021; Yosemite (8 years), Yellowstone (6),
  Glacier, Grand Canyon and Statue of Liberty (5 each) lead.
- **Bot-only alerts** have the bot's wording (sometimes truncated), no NPS id
  and never an observed end.
- **Start censoring.** 604 alerts have no capture before their first sighting
  (`start_censored`), mostly the first copy of a park's file.

## Coverage by year

| Year | Parks captured | Near-continuous park-years | Alerts first seen (of which bot-only) |
| --- | --- | --- | --- |
| 2016 | 444 | 0 | 1,167 (0) |
| 2017 | 453 | 28 | 1,264 (0) |
| 2018 | 436 | 2 | 1,068 (0) |
| 2019 | 442 | 3 | 1,125 (0) |
| 2020 | 459 | 19 | 2,090 (0) |
| 2021 | 452 | 32 | 1,859 (0) |
| 2022 | 450 | 11 | 2,156 (0) |
| 2023 | 448 | 11 | 1,849 (0) |
| 2024 | 423 | 7 | 2,271 (759) |
| 2025 | 451 | 2 | 1,880 (566) |
| 2026 | 265 | 0 | 594 (499) |

There is a known thin stretch from **October to December 2025**: the feed had
gone empty, polling had not started, and only bot posts cover it.

## Completeness

Two independent estimates (`archive/unified/completeness.py`; aggregates only):

1. **Baseline.** Landlog's 2026 polling saw about 2,970 new alerts a year
   across all parks. If earlier years were similar, the archive holds 34 to 66%
   of each year's alerts.
2. **Detection model.** Simulating alerts with real 2026 lifetimes (median 15
   days, 90th percentile 330 days) against each park-year's actual capture
   times gives the share a capture would have caught. The mean chance of
   detecting an alert runs from 0.32 (2018) to 0.60 (2022).

| Year | Alerts in archive | Model estimate of true total | Share captured |
| --- | --- | --- | --- |
| 2016 | 1,167 | 2,764 | 42% |
| 2017 | 1,264 | 2,385 | 53% |
| 2018 | 1,068 | 3,184 | 34% |
| 2019 | 1,125 | 2,796 | 40% |
| 2020 | 2,090 | 4,183 | 50% |
| 2021 | 1,859 | 3,287 | 57% |
| 2022 | 2,156 | 3,392 | 64% |
| 2023 | 1,849 | 3,476 | 53% |
| 2024 | 2,271 | 3,442 | 66% |
| 2025 | 1,880 | 3,326 | 57% |

Short alerts are missed most. Bot posts don't close the gap: in 2026 only
about 12% of the alerts Landlog polled had a matching bot post.

## Suitable uses

- Text analysis of alert wording and how it changed over a decade.
- Which kinds of closures and hazards parks post, by park, category and season,
  **as a sample**, not as complete counts.
- Long-lived alerts (months or more), which the archive catches well.
- Day-level timelines for the 115 near-continuous park-years.
- Research on web archive coverage of government sites.

**Not suitable** for complete counts or rates across parks or years without the
completeness adjustment, for durations of short alerts, or for any safety or
trip decision. Check [nps.gov](https://www.nps.gov) for current conditions.

## Biases and limitations

- **Archive attention is uneven.** Popular parks were copied far more often
  (Yosemite and Yellowstone near-daily, small sites a few times a year), so raw
  counts over-represent famous parks.
- **Short alerts vanish.** An alert up for a few days is caught only if a copy
  happened in that window.
- **2024 onward leans on bot posts**, whose wording is the bot's and whose
  alerts have no end. The bots also missed alerts and had outages.
- **Matching is heuristic.** Bot posts are linked to feed alerts by title and
  timing; some links are wrong and some true links were missed (`match` says
  which rule linked each post).
- **Removal can be early** when a capture was partial or the park briefly
  pulled an alert; `reappeared` events show when it came back.
- **Text quirks.** Some feed records were URL-encoded; text is decoded. Long
  bot posts are truncated.

## Joining to the polled dataset

- Same alert: `(park_code, nps_alert_id_norm)`. The feed writes ids 8-4-4-16;
  the API may write 8-4-4-4-12, so compare the normalised form.
- Same wording: `content_hash`.
- 1,531 archive alerts were last seen on or after January 3, 2026
  (`overlaps_collected_period`), almost all from bot posts. For that period,
  prefer the polled dataset.
- Never add archive counts to polled counts as if they were one series.

## Licence

**Not settled. Do not publish until it is.**

- NPS alert text is a work of the U.S. federal government and in the public
  domain in the United States.
- `end_of_term` data: the End of Term Web Archive releases its data under
  CC0 1.0.
- `wayback_alerts_json`: the Internet Archive's terms govern access to its
  copies; the underlying content is public domain NPS text.
- `arquivo_pt`: Arquivo.pt's terms of reuse have not been checked.
- `parks_alerts_bot`: the bot posts carry no licence. The alert text inside
  them is NPS's, but the posts, their selection and the account metadata are
  the operator's. Ask the operator before republishing them.

Until this is settled, a release could leave out `archive_bot_posts` and the
1,824 bot-only alerts, or ask the bot operator for permission. The compilation
itself (structure, ids, windows, coverage tables) is Landlog's own work.

## Citation

```bibtex
@misc{landlog_nps_alert_archive_2026,
  title        = {NPS Park Alerts from Web Archives (2016-2026)},
  author       = {{Landlog}},
  year         = {2026},
  howpublished = {\url{https://landlog.io}},
  note         = {Reconstructed from Internet Archive Wayback Machine, Arquivo.pt and End of Term Web Archive copies of nps.gov alert files, and Parks Alerts bot posts}
}
```

Please also credit the archives: Internet Archive Wayback Machine, Arquivo.pt,
the End of Term Web Archive, and the Parks Alerts bots by Jon Sagara.

## Maintenance

- Maintainer: Landlog ([landlog.io](https://landlog.io),
  [GitHub](https://github.com/galustee/NPSAlertHistory)). Report problems as
  GitHub issues.
- Update frequency: **rarely.** The feed archive is closed (the file has been
  empty since late 2025), so new versions come only from rebuilds (new archive
  copies found, better matching) or new bot posts.
- Versions are dated builds; `summary.json` records the build time, inputs and
  rules. `archive_alert_id` is stable across builds.
- Rebuild: `python -I archive/unified/build.py --wayback ... --arquivo ... --eot ... --bots ... --out ...`

This dataset is not produced or endorsed by the National Park Service, the
Internet Archive, Arquivo.pt, the End of Term project or the Parks Alerts bot.
