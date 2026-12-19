# Unified archive dataset

One dataset of NPS alert history from every archive source the project has
harvested, built to sit next to Landlog's own polled data.

It is a **separate dataset** (`era = 'archive'`). It is never written to the
database and never mixed into the polled Kaggle release. Every row says which
sources back it.

## Sources

| Source tag | What it is | Years | Built by |
| --- | --- | --- | --- |
| `wayback_alerts_json` | Wayback Machine copies of `nps.gov/{park}/nps-alerts-{park}.json` | 2016 to late 2025 | `archive/harvest.py` |
| `arquivo_pt` | Arquivo.pt copies of the same file | 2016 to 2021 | `archive/arquivo/harvest.py` |
| `end_of_term` | End of Term Web Archive copies of the same file (CC0) | 2016-17, Dec 2020, Oct 2024 to Mar 2025 | `archive/eot_harvest.py` |
| `parks_alerts_bot` | Parks Alerts bot posts on Mastodon and Bluesky | Jan 2024 to now | `archive/bots/` |

`inputs/eot/` holds the two End of Term files this build reads, so the build
can run anywhere. The other inputs stay where their harvests wrote them.

## How sources are combined

1. **One series of captures per park.** The three feed archives hold copies of
   the same file, so their captures are pooled into one time-ordered series. The
   same park at the same second is one capture, whichever archives hold it
   (`archive_captures.sources`). Each source fills the others' gaps, so start and
   end windows are tighter than any one source gives.
2. **One alert per `(park_code, nps_alert_id)`**, as in the polled data. Each
   distinct wording (title and description) is a version. A wording change while
   the alert is up is an `edited` event.
3. **Removal** is the same rule as the harvesters: an alert is gone after two
   successive non-empty captures without it, dated to the first of them. Empty
   captures are not evidence of removal (big parks have bursts of empty copies).
4. **Bot posts are presence only.** A post proves the alert existed when it was
   posted; no post proves nothing. The bots post every new alert *and every
   edit*, and parks often retitle an alert as they edit it (Grand Canyon puts
   the date in its title every day), so posts are linked into chains: a post
   joins the alert of the same park's earlier post when they share a category,
   the last post is at most 14 days old, and the titles match once dates and
   numbers are dropped (half their words in common, or the same text before a
   colon, as in "Paradise Road Status: ..."). A chain starts on a feed alert with
   the same title (or title prefix, as the bots truncate) seen within 120 days,
   or on a similar feed title, or else as a `bot_only` alert with a
   `synthetic_id` whose later posts become its versions. The same alert posted on
   both Mastodon and Bluesky within 3 days counts once
   (`archive_bot_posts.duplicate_of_post_id`). The bot's "Issued" time is kept as
   `nps_issued_at` and tightens the start window.
5. **The retired feed.** The old feed file went permanently empty in late 2025.
   Empty captures after a park's last non-empty one (and after Sep 1, 2025) are
   flagged `feed_retired` and do not count as coverage or as "no alerts".

## Build of 2026-12-19 (all four sources)

1,064,673 pooled captures from 474 parks (20,582 duplicate captures merged,
2,589 of them held by two archives; 27,398 retired-feed captures set aside).
19,886 alerts, 34,214 versions, 51,934 events (19,886 appeared, 12,670 edited,
16,587 removed, 2,791 reappeared). 15,514 alerts come from the feed archives
and 4,372 only from bot posts. 13,796 have an observed end; 604 have no start
bound. Half the alerts have a longest gap between sightings over 31 days.
Of 11,279 bot posts, 4,159 matched a feed alert, 2,668 were cross-platform
duplicates and 4,452 became bot-only alerts. 115 park-years are near-continuous
(most in 2017, 2020 and 2021).

| Year | Parks captured | Near-continuous | Alerts first seen (bot-only) |
| --- | --- | --- | --- |
| 2016 | 444 | 0 | 1,167 (0) |
| 2017 | 454 | 28 | 1,264 (0) |
| 2018 | 436 | 2 | 1,068 (0) |
| 2019 | 442 | 3 | 1,125 (0) |
| 2020 | 459 | 19 | 2,090 (0) |
| 2021 | 452 | 32 | 1,859 (0) |
| 2022 | 450 | 11 | 2,156 (0) |
| 2023 | 448 | 11 | 1,849 (0) |
| 2024 | 423 | 7 | 3,713 (2,210) |
| 2025 | 451 | 2 | 2,748 (1,425) |
| 2026 | 265 | 0 | 832 (737) |

From 2024 most new alerts come from bot posts, so their wording is the bot's
and their end is unknown.

## Files (`--out`, gzip JSONL)

| File | One row per | Matches polled table |
| --- | --- | --- |
| `archive_alerts` | alert | `alerts` |
| `archive_alert_versions` | wording of an alert | `alert_versions` |
| `archive_alert_events` | appeared / edited / removed / reappeared | `alert_events` |
| `archive_sightings` | alert version and UTC day | (none: archive evidence) |
| `archive_captures` | pooled capture | (like `poll_runs`, per park) |
| `archive_bot_posts` | bot post | (none) |
| `park_coverage` | park and year | (none) |
| `summary.json` | build | counts, duplicates removed, rules |

Column notes:

- `content_hash` is computed exactly as `contentHash()` in `lib/alert-hash.ts`,
  so an archive version and a polled version with the same wording share a hash.
- `nps_alert_id_norm` is the id as bare upper-case hex. The feed writes ids
  8-4-4-16 and the API may write them 8-4-4-4-12; join to polled alerts on
  `(park_code, nps_alert_id_norm)`.
- Times are windows, as in the polled data. An alert started in
  `(start_not_before, first_seen_at]` (`start_censored` when unknown) and ended in
  `(last_seen_at, removed_at]` when `end_observed`. Each event has `not_before`
  and `occurred_at`.
- `max_gap_days` is the longest stretch between two sightings. Archive captures
  can be weeks or months apart, so an alert "up" across a long gap is an
  inference, not an observation. `archive_sightings` shows exactly which days it
  was seen and by which sources.
- `park_coverage.near_continuous` marks park-years with a usable capture in 45
  or more ISO weeks: the only park-years fit for day-level claims.
- `overlaps_collected_period` marks archive alerts last seen on or after Jan 3,
  2026, when Landlog's polling began (bot posts only).

## Run

From the repo root (stdlib only, no pandas):

```
python -I archive/unified/build.py \
  --wayback archive/harvest-out/dataset \
  --arquivo archive/arquivo/out/dataset \
  --eot archive/unified/inputs/eot \
  --bots ../nps-alert-history-bots/archive/bots-out/release/parks_alerts_bot_posts.jsonl \
  --out archive/unified-out
```

Any source can be left out. Output is not committed: the bot posts have no
licence to republish yet, and Arquivo.pt's reuse terms are unverified.
