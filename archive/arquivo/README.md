# Arquivo.pt copies of the NPS alert feeds

This folder holds a separate archive-derived dataset. It is not mixed with Landlog's polled data and is never written to Supabase. Every row carries `source=arquivo_pt`.

## What was harvested

The harvest made one prefix CDX query against Arquivo.pt (`https://arquivo.pt/wayback/cdx`) for each park code in `park-names-mapping.json`, 476 codes in all. Each park got two queries: `www.nps.gov/{park}/nps-alerts-{park}.json` and the Spanish feed `www.nps.gov/es/{park}/nps-alerts-es-{park}.json`. Because these are prefix queries, the `?dt=` cache-buster variants are included. Each distinct digest was then fetched once through the raw `id_` replay. The harvest ran at one request per second with a generic User-Agent that carries no contact details.

Results from the 2026-12-14 run:

| | |
|---|---|
| Capture rows | 1,798 (1,790 status 200, 6 status 503, 2 status 404) |
| Parks | 256 English feeds; no Spanish feed was ever captured |
| Span | 2016-05-13 to 2021-10-29 |
| Rows by year | 2016: 35, 2017: 19, 2018: 623, 2019: 523, 2020: 417, 2021: 181 |
| Distinct payloads fetched | 1,208, with no fetch failures |
| Versions (park × digest) | 1,306, of which 108 were "no alerts in effect" |
| Alert intervals / distinct alert keys | 2,302 / 2,281; 1,390 have an observed end and 1,855 a start bound |
| `dt` vs capture time | 100% within 60 s |

Coverage is thin outside a handful of parks. The median park has 3 capture days in total, 93 parks have only 1, 95 have 5 or more, and 17 have 20 or more. The best-covered parks are grca 113 days, yose 105, pore 79, seki 71, deva 64, lavo 62, pinn 54 and depo 49.

## Payload formats found

- `{"CEDATA":[{FIC_title, FIC_description, FIC_category, FIC_unique_id, FIC_start_date, FIC_end_date, ...}]}`: the main format, 2016–2021. `FIC_start_date` is filled in only on some alerts.
- Early 2016: `CHOOSERDATA` (an index with `FIC_display_setting`) plus `CEDATA`. In this format the text fields are URL-encoded (`%20`) and are decoded during the build. A `CHOOSERDATA` with an empty `CEDATA` means no alerts.
- 12 captures from May 2018 are UTF-16 with a byte-order mark. They are decoded correctly.

## Files in `out/dataset/` (JSONL; Parquet too when pandas/pyarrow are installed)

These files use the same layout, column names and `alert_key` as the Wayback harvester (`archive/harvest.py`, source `wayback_alerts_json`), so the two sources can be stacked and told apart by `source`.

- `captures`: one row per archive capture: `park_code`, `capture_time`, `digest`, `statuscode`, `url`, `usable`, `source`. Extra columns: `lang`, `mime`, `dt_param`, `dt_lag_seconds`, `collection`, `replay_url`, `alert_count`.
- `versions`: one row per park and distinct digest: `alert_count`, `alert_keys`, plus `lang` and `schema`.
- `alerts`: one interval per alert run, built with the Wayback harvester's rule (a run closes after 2 successive captures without the alert). Fields: `not_seen_before`, `first_seen_in_archive`, `last_seen_in_archive`, `not_seen_after`, `end_observed`, `snapshot_times`, `sample_snapshot_url` and `raw`. Extra columns: `lang`, `nps_start_date`, `nps_end_date` and `region_code`. `nps_alert_id` is filled on every row, from `FIC_unique_id`.
- `alert_observations`: one row per capture per alert present.
- `park_coverage.csv`: per park, language and year: capture rows, capture days, usable days, distinct versions, and the median and maximum gap in days.
- `summary.json`: the run totals.

A caveat on `alert_key`: it is a hash of the title and description, as in the Wayback harvester. When NPS edits an alert's text, the alert gets a new key, and the old key's interval ends there. For example, Yosemite's Mariposa Grove closure changed its title from "closed until fall 2017" to "closed until June 15, 2018" under the same NPS id. Group by `nps_alert_id` to follow an alert across edits.

Raw payloads (`out/raw/`) and CDX answers (`out/cdx/`) stay on the PC that ran the harvest and are not committed, because Arquivo.pt's reuse terms are unverified. Each capture links back to its `replay_url`.

## Rerun

```
python -I archive/arquivo/harvest.py            # cdx, fetch, build
python -I archive/arquivo/harvest.py build      # rebuild from the saved raw files
```

Each step is resumable and skips work that is already done.

## Not done here

The intervals in this folder use Arquivo.pt captures only. On their own they are wide: outside about 20 parks, the captures are weeks or months apart. Tight bounds need Arquivo.pt pooled with Wayback, End of Term and the other sources in one time-ordered series, as the report's interval-censoring plan describes.
