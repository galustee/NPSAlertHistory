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
| Distinct feed states | 1,281, of which 99 were "no alerts in effect" |
| Alert rows / distinct alerts | 3,975 / 1,655, all keyed by the NPS `FIC_unique_id` |
| `dt` vs capture time | 100% within 60 s |

Coverage is thin outside a handful of parks. The median park has 3 capture days in total, 93 parks have only 1, 95 have 5 or more, and 17 have 20 or more. The best-covered parks are grca 113 days, yose 105, pore 79, seki 71, deva 64, lavo 62, pinn 54 and depo 49.

## Payload formats found

- `{"CEDATA":[{FIC_title, FIC_description, FIC_category, FIC_unique_id, FIC_start_date, FIC_end_date, ...}]}`: the main format, 2016–2021. `FIC_start_date` is filled in only on some alerts.
- Early 2016: `CHOOSERDATA` (an index with `FIC_display_setting`) plus `CEDATA`. In this format the text fields are URL-encoded (`%20`) and are decoded during the build. A `CHOOSERDATA` with an empty `CEDATA` means no alerts.
- 12 captures from May 2018 are UTF-16 with a byte-order mark. They are decoded correctly.

## Files in `out/dataset/` (gzipped JSONL, plus CSV)

- `captures`: one row per archive capture: park, `captured_at` (UTC), URL, status, digest, `dt_param` and its lag, `replay_url`, `content_id`, `alert_count`. Non-200 rows are kept as no-content observations.
- `contents`: one row per distinct parsed feed state per park: `content_id` (a hash of park, language and the sorted alert ids and text), schema, alert count, first and last seen, digests.
- `alerts`: the normalized alerts in each content: `alert_id`, `alert_key` (the NPS id, or a text hash as fallback), title, description, category, links, start and end dates, site and region codes.
- `alert_observations`: one row per capture per alert present. These are the presence points that the cross-archive interval build will use.
- `park_coverage.csv`: per park, language and year: capture rows, capture days, parsed days, distinct contents, and the median and maximum gap in days.
- `summary.json`: the run totals.

Raw payloads (`out/raw/`) and CDX answers (`out/cdx/`) stay on the PC that ran the harvest and are not committed, because Arquivo.pt's reuse terms are unverified. Each capture links back to its `replay_url`.

## Rerun

```
python -I archive/arquivo/harvest.py            # cdx, fetch, build
python -I archive/arquivo/harvest.py build      # rebuild from the saved raw files
```

Each step is resumable and skips work that is already done.

## Not done here

Alert intervals (start and end bounds) are not computed in this folder. They need Arquivo.pt pooled with Wayback, End of Term and the other sources in time order, as the report's interval-censoring plan describes. On its own, Arquivo.pt is too sparse for useful bounds outside about 20 parks.
