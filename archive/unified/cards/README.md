---
# Hugging Face dataset card. DRAFT: not published yet.
pretty_name: NPS Park Alerts from Web Archives (2016-2026)
language:
- en
license: cc-by-nc-4.0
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
- config_name: park_coverage
  data_files:
  - split: train
    path: data/park_coverage.jsonl.gz
---

# NPS Park Alerts from Web Archives (2016-2026)

Closures, cautions, dangers and general notices that U.S. National Park Service
(NPS) units posted on nps.gov, **rebuilt from web archive copies** of the alert
file each park's web pages loaded.

NPS shows only the alerts that are live right now and keeps no public history.
This dataset recovers what the web archives kept of the years before
[Landlog](https://landlog.io) began polling the NPS API on January 3, 2026.

| | |
| --- | --- |
| Alerts | **15,395** |
| Wordings (versions) | 29,435 |
| Change events | 46,798 (15,395 appeared, 12,436 edited, 16,322 removed, 2,645 reappeared) |
| Parks | 474 with archive captures, 449 with at least one alert |
| Period | Nov 2015 to Sep 2026 (most parks' alert files went empty in late 2025) |
| Archived copies | 1,063,428 captures of the alert file |
| Sources | Internet Archive Wayback Machine, End of Term Web Archive |
| Licence | CC BY-NC 4.0 |

> **This is an archive reconstruction, not a log.** The archives copied each
> park's alert file at irregular moments: daily for a few big parks, weekly or
> monthly for most, rarely for small ones. Start and end times are **windows**,
> often weeks wide, and the archive holds an estimated 32 to 62% of a typical
> year's alerts (see [Completeness](#completeness)). Only 112 park-years have
> near-continuous coverage. Read [How to read the times](#how-to-read-the-times)
> before doing any duration or count analysis.

## Companion dataset

This is the **archive** dataset (`era = 'archive'`). Landlog's **polled**
dataset, *U.S. National Park Service Alert History*, covers January 3, 2026
onward, polled from the NPS API every 15 minutes. The two are published
separately on purpose and are never merged: the polled data is a complete
record, and the archive data is a sample. They share column names and the same
`content_hash`, so you can read them side by side (see
[Joining to the polled dataset](#joining-to-the-polled-dataset)). The Landlog
website draws on further sources that are not part of this release, so its
pages may show alerts this dataset lacks.

## Sources

| `source` tag | What it is | Years | Alerts it backs |
| --- | --- | --- | --- |
| `wayback_alerts_json` | Internet Archive [Wayback Machine](https://web.archive.org) copies of `nps.gov/{park}/nps-alerts-{park}.json` | Nov 2015 to 2026 | 15,395 |
| `end_of_term` | [End of Term Web Archive](https://eotarchive.org) copies of the same file | 2016-17, Dec 2020, Oct 2024 to Mar 2025 | 1,217 |

The feed file was the JSON that each nps.gov park page fetched to show its
alert banner. NPS stopped filling it in for most parks in late 2025, so
coverage thins out from then on. Every End of Term alert is also in the Wayback
copies; End of Term adds extra captures that narrow time windows.

## Collection method

1. **Harvest.** Every archived copy of each park's alert file was listed
   through each archive's index (Wayback CDX API, End of Term's public S3
   indexes) and downloaded at no more than one request per second. Code:
   [`archive/`](https://github.com/galustee/NPSAlertHistory/tree/main/archive).
2. **Pool.** Both archives copied the same file, so their copies are merged into
   one time-ordered series per park. Copies of the same park at the same second
   are one capture (20,037 duplicates merged, 2,044 of them held by both
   archives).
3. **Track.** Each park's series is walked in time order. An alert is one
   `(park_code, nps_alert_id)`. Each distinct title and description is a
   version, and a wording change while the alert is up is an `edited` event.
4. **Removal.** An alert is `removed` after two successive non-empty captures
   without it, dated to the first of them. Empty captures don't count as
   evidence of removal, because big parks have bursts of empty copies.
5. **Retired feed.** Empty captures after a park's last non-empty one, and
   after September 1, 2025, are flagged `feed_retired` (27,398 captures). They
   count neither as coverage nor as "no alerts".

No text was edited, translated or labelled by hand. Text that the feed stored
URL-encoded is decoded. All rules are constants at the top of `build.py` and
are recorded in `summary.json`.

## Files and schema

Gzip-compressed JSON Lines, UTF-8, one object per line. Times are UTC ISO 8601
(`...Z`). Lists are JSON arrays.

| File | One row per | Rows |
| --- | --- | --- |
| `archive_alerts` | alert | 15,395 |
| `archive_alert_versions` | distinct wording of an alert | 29,435 |
| `archive_alert_events` | appeared, edited, removed or reappeared event | 46,798 |
| `archive_sightings` | alert version and UTC day it was seen | 311,392 |
| `archive_captures` | pooled archive copy of a park's alert file | 1,063,428 |
| `park_coverage` | park and year | 4,733 |
| `summary.json` | build | counts and rules |

Join everything on `archive_alert_id` and `park_code`. `archive_alert_id` is
16 hex characters and stays the same across builds for the same park and
alert. `park_code` is the four-letter NPS unit code, such as `yose`.

### `archive_alerts`

| Column | Type | Meaning |
| --- | --- | --- |
| `archive_alert_id` | string | Key of this dataset |
| `park_code` | string | NPS unit code |
| `nps_alert_id` | string, null | NPS's id as written in the feed (null for the 2 alerts that had none) |
| `nps_alert_id_norm` | string, null | The id as bare upper-case hex, for joining to the polled dataset |
| `synthetic_id` | string, null | `archive:...` for feed alerts that had no id |
| `first_seen_at` | datetime | First capture that showed the alert |
| `last_seen_at` | datetime | Last capture that showed it |
| `start_not_before` | datetime, null | The alert started after this (the previous non-empty capture) |
| `start_censored` | boolean | True when there is no earlier capture, so the start is unknown |
| `removed_at` | datetime, null | First capture without it (when `end_observed`) |
| `end_observed` | boolean | True when the archive saw it go. False means it was still up at the last capture, or the end is unknown |
| `nps_issued_at` | datetime, null | Always null in this release (kept for schema compatibility) |
| `version_count` | integer | Number of wordings |
| `sighting_count` | integer | Captures that showed it |
| `max_gap_days` | number, null | Longest stretch between two sightings |
| `sources` | list of string | Source tags backing the alert |
| `source_count` | integer | Length of `sources` |
| `bot_post_count` | integer | Always 0 in this release (kept for schema compatibility) |
| `evidence` | string | Always `feed` in this release |
| `overlaps_collected_period` | boolean | Last seen on or after Jan 3, 2026, when polling began |
| `era` | string | Always `archive` |

### `archive_alert_versions`

| Column | Type | Meaning |
| --- | --- | --- |
| `archive_alert_id`, `park_code`, `nps_alert_id` | string | As above |
| `seq` | integer | 1 for the first wording seen, then 2, 3 ... |
| `content_hash` | string | SHA-256 of the normalised wording, computed exactly as in the polled dataset |
| `text_key` | string | Short hash of park, title and description, used to tell wordings apart |
| `title`, `description` | string | Alert text as published (description is plain text) |
| `category` | string, null | `Park Closure`, `Information`, `Caution` or `Danger` (a few are null or `Warning`) |
| `url` | string, null | Link NPS attached to the alert |
| `nps_start_date`, `nps_end_date` | string, null | Dates from the feed record, when it had them |
| `first_seen_at`, `last_seen_at` | datetime | First and last sighting of this wording |
| `sighting_count` | integer | Sightings of this wording |
| `sources` | list of string | Sources that saw this wording |
| `first_source` | string | Source of the first sighting |
| `raw` | object | The original feed record, as archived |
| `era` | string | `archive` |

### `archive_alert_events`

| Column | Type | Meaning |
| --- | --- | --- |
| `archive_alert_id`, `park_code`, `nps_alert_id` | string | As above |
| `type` | string | `appeared`, `edited`, `removed`, `reappeared` |
| `occurred_at` | datetime | The capture that showed the change |
| `not_before` | datetime, null | The change happened after this; null when unknown |
| `version_seq` | integer | Wording after the change |
| `evidence_sources` | list of string | Sources behind the event |
| `era` | string | `archive` |

### `archive_sightings`

One row per alert version per UTC day it was seen: `archive_alert_id`,
`park_code`, `nps_alert_id`, `version_seq`, `day` (date), `first_at` and
`last_at` (datetime), `count` (integer) and `sources` (list). This is what the
archives actually show; everything else is inferred from it.

### `archive_captures`

One row per pooled capture: `park_code`, `captured_at`, `sources`, `refs`
(an object mapping each source tag to the archived copy's URL or record),
`alert_count`, `used_for_timeline` (false for empty copies) and
`feed_retired`. Use it to see exactly when a park was and wasn't captured.

### `park_coverage`

One row per park and year with any capture: `park_code`, `year`,
`capture_days`, `weeks_with_capture`, `near_continuous` (true when 45 or more
ISO weeks have a usable capture) and `sources`.

## How to read the times

- **Every time is a window.** An alert started in `(start_not_before,
  first_seen_at]` and, when `end_observed`, ended in `(last_seen_at,
  removed_at]`. Events have `not_before` and `occurred_at`. Use both ends.
- **Windows are wide.** The median start window ranges by year from 17 days
  (2021) to 102 days (2018), and the median end window from 17 days (2025) to
  75 days (2018). Half of all alerts have a gap of over 32 days between two
  sightings (`max_gap_days`), so an alert being "up" across a gap is an
  inference, not an observation.
- **Day-level claims** are only valid for park-years with
  `park_coverage.near_continuous = true` (112 of 4,733, across 61 parks).
  They cluster in 2017, 2020 and 2021. Yosemite (8 years) and Yellowstone (6)
  lead, followed by Glacier and Statue of Liberty (5 each).
- **Start censoring.** 604 alerts have no capture before their first sighting
  (`start_censored`). Most are in the first copy of a park's file.

## Coverage by year

| Year | Parks captured | Near-continuous park-years | Alerts first seen |
| --- | --- | --- | --- |
| 2016 | 444 | 0 | 1,165 |
| 2017 | 453 | 28 | 1,264 |
| 2018 | 436 | 2 | 1,014 |
| 2019 | 441 | 3 | 1,074 |
| 2020 | 459 | 16 | 2,081 |
| 2021 | 452 | 32 | 1,852 |
| 2022 | 450 | 11 | 2,159 |
| 2023 | 448 | 11 | 1,850 |
| 2024 | 423 | 7 | 1,467 |
| 2025 | 451 | 2 | 1,359 |
| 2026 | 265 | 0 | 95 |

**Known gap:** coverage is thin from about October 2025 to January 2, 2026.
Most alert files had gone empty by then, and the polled dataset starts on
January 3, 2026.

## Completeness

Two independent estimates (`archive/unified/completeness.py`, which publishes
aggregates only):

1. **Baseline.** Landlog's 2026 polling saw about 2,970 new alerts a year
   across all parks. If earlier years had a similar number, the archive holds
   roughly 34 to 73% of each year's alerts.
2. **Detection model.** Simulated alerts with real 2026 lifetimes (median 14
   days, 90th percentile 338 days) are checked against each park-year's actual
   capture times to find the share that a capture would have caught. The mean
   chance of detecting an alert ranges from 0.30 (2018) to 0.58 (2022).

| Year | Alerts in archive | Model estimate of true total | Share captured |
| --- | --- | --- | --- |
| 2016 | 1,165 | 2,828 | 41% |
| 2017 | 1,264 | 2,437 | 52% |
| 2018 | 1,014 | 3,201 | 32% |
| 2019 | 1,074 | 2,786 | 39% |
| 2020 | 2,081 | 4,270 | 49% |
| 2021 | 1,852 | 3,329 | 56% |
| 2022 | 2,159 | 3,480 | 62% |
| 2023 | 1,850 | 3,544 | 52% |
| 2024 | 1,467 | 3,377 | 43% |
| 2025 | 1,359 | 3,477 | 39% |

Short alerts are missed most often.

## Suitable uses

- Text analysis of alert wording and how it changed over a decade.
- Which kinds of closures and hazards parks post, by park, category and
  season, **as a sample**, not as complete counts.
- Long-lived alerts (lasting months or more), which the archive catches well.
- Day-level timelines for the 112 near-continuous park-years.
- Research on how well web archives cover government sites.

**Not suitable** for complete counts or rates across parks or years without the
completeness adjustment, for the durations of short alerts, or for any safety
or trip decision. Check [nps.gov](https://www.nps.gov) for current conditions.

## Biases and limitations

- **Archive attention is uneven.** Popular parks were copied far more often
  (Yosemite and Yellowstone near-daily, small sites a few times a year), so raw
  counts over-represent famous parks.
- **Short alerts vanish.** An alert that was up for only a few days is caught
  only if a copy happened during that time.
- **Removal can be early** when a capture was partial or the park briefly
  pulled an alert. `reappeared` events show when it came back.
- **Late 2025 is thin**, as the alert file was retired.

## Joining to the polled dataset

- Same alert: `(park_code, nps_alert_id_norm)`. The feed writes ids as 8-4-4-16
  characters, while the API may write 8-4-4-4-12, so compare the normalised
  form.
- Same wording: `content_hash`.
- 1,030 archive alerts were last seen on or after January 3, 2026
  (`overlaps_collected_period`). For that period, prefer the polled dataset.
- Never add archive counts to polled counts as if they were one series.

## Licence

The compilation (structure, ids, derived timelines, events and coverage tables)
is released under
[Creative Commons Attribution-NonCommercial 4.0 (CC BY-NC 4.0)](https://creativecommons.org/licenses/by-nc/4.0/).

- **NPS:** Original park alert text was created by the U.S. National Park
  Service (nps.gov) and is in the public domain under 17 U.S.C. § 105. The NPS
  Arrowhead symbol is a registered trademark and is not included or implied.
  This dataset is not endorsed by the NPS.
- **Internet Archive:** Historical captures of nps.gov alert feeds were
  retrieved from the Internet Archive Wayback Machine
  (https://web.archive.org). Access is governed by its Terms of Use
  (https://archive.org/about/terms.php).
- **End of Term Web Archive:** End of Term Web Archive data was accessed in
  December 2026 from https://registry.opendata.aws/eot-web-archive (CC0).

## Citation

```bibtex
@misc{landlog_nps_alert_archive_2026,
  title        = {NPS Park Alerts from Web Archives (2016-2026)},
  author       = {{Landlog}},
  year         = {2026},
  howpublished = {\url{https://landlog.io}},
  note         = {Reconstructed from Internet Archive Wayback Machine and End of Term Web Archive copies of nps.gov alert files. CC BY-NC 4.0}
}
```

Please also credit the Internet Archive Wayback Machine and the End of Term Web
Archive.

## Maintenance

- Maintainer: Landlog ([landlog.io](https://landlog.io),
  [GitHub](https://github.com/galustee/NPSAlertHistory)). Please report
  problems as GitHub issues.
- Update frequency: **rarely.** The alert file is retired, so new versions come
  only from rebuilds (for example, when newly found archive copies or improved
  rules are added).
- Versions are dated builds. `summary.json` records the build time, inputs and
  rules. `archive_alert_id` stays the same across builds.
- Rebuild: `python -I archive/unified/build.py --wayback <harvest dataset> --eot archive/unified/inputs/eot --out <dir>`

This dataset is not produced or endorsed by the National Park Service, the
Internet Archive or the End of Term project.
