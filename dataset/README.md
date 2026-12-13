# U.S. National Park Service Alert History

Alerts that U.S. National Park Service units post through the
[NPS Data API](https://www.nps.gov/subjects/developer/index.htm): closures,
cautions, dangers and general information. The NPS API only shows alerts that
are live right now. This dataset keeps every one seen since **January 3, 2026**,
every change to its wording, and when it appeared and disappeared.

Collected by [Landlog](https://landlog.io) ([source](https://github.com/galustee/NPSAlertHistory)).
Updated monthly.

## Files

Each table ships as CSV and Parquet. Times are UTC (ISO 8601). Join on
`park_code` and `(park_code, nps_alert_id)`.

| File | One row per | Key columns |
| --- | --- | --- |
| `parks` | NPS unit | `park_code`, `name`, `designation`, `designation_group`, `states`, `latitude`, `longitude` |
| `alerts` | alert | `first_seen_at`, `last_seen_at`, `removed_at`, `is_current`, `first_seen_censored`, `version_count`, `era` |
| `alert_versions` | distinct wording of an alert | `seq`, `title`, `description` (plain text), `category`, `url`, `nps_date`, `content_hash`, `first_seen_at`, `last_seen_at` |
| `alert_events` | detected change | `type` (appeared, edited, removed, reappeared), `not_before`, `occurred_at`, `version_seq` |
| `poll_runs` | collection attempt | `started_at`, `status`, `trigger`, `inferred`, counts of each event type |

## How to read the times

- **Every event is a window.** The change happened after `not_before` and no later
  than `occurred_at`. `occurred_at` is the poll that noticed it; `not_before` is
  the successful poll before that. Use both.
- **The NPS API refreshes alerts about every 2 hours**
  ([changelog](https://www.nps.gov/subjects/developer/changelog.htm)), so no
  window is meaningfully narrower than that.
- **`nps_date` is a date, not a time.** The API's `lastIndexedDate` is always
  midnight; it marks when NPS last re-indexed the alert, which also happens with
  no edit. It is not a publish time.
- **Removal** is recorded after an alert is missing from two consecutive
  successful polls, dated to the first of them.

## Eras

| | Era 1 (`legacy`) | Era 2 (`era2`) |
| --- | --- | --- |
| Period | Jan 3, 2026 to cutover | cutover onward |
| Polling | GitHub Actions, about hourly from March to August, falling to about 2 a day by December (see Coverage) | every 15 minutes |
| Wording changes | at most one version per alert per NPS date: a second edit on the same day replaced the first | every distinct wording |
| Removal times | not observed; removals before cutover are wide windows ending at the last era 1 poll | observed to within one poll |
| `poll_runs` | from GitHub's run history from Mar 5, 2026; inferred from data before that (`inferred = true`, undercounts) | complete |

## Censoring and gaps

- `first_seen_censored = true` marks alerts that were already live when
  collection began (first seen Jan 3 to 9, 2026 with an NPS date 48 hours or
  more earlier). Their true start is unknown.
- Alerts posted and removed between two polls were never seen. This was most
  likely from September to December 2026, when polls were furthest apart.
- The Coverage section below lists polls per day and every gap over 6 hours.

## Suitable uses

Text analysis of alert wording; counts by park, category, region and season;
how often and how much alerts are edited. Duration analysis (how long alerts
stay up) is valid for era 2, and for era 1 only as bounds.

**Not suitable** for safety or trip decisions. This is a historical record,
not a live feed. Check [nps.gov](https://www.nps.gov) for current conditions.

## Licence and attribution

Alert text is a work of the U.S. government and in the public domain. The
compilation is released under [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/).
Source: National Park Service Data API. This dataset is not produced or
endorsed by the National Park Service.
