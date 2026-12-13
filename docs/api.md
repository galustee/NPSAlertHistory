# Landlog public API (v1)

Read-only JSON over HTTPS at `https://landlog.io/api/v1`. No key is needed.
Responses are cached for five minutes (`s-maxage=300`) and send
`Access-Control-Allow-Origin: *`. Errors are `{"error": "<message>"}` with a
4xx or 5xx status. Shapes only grow: fields are added, never renamed or removed.

Landlog is not affiliated with the National Park Service. Alert wording is NPS
text as published.

## Time fields

| Field | Meaning |
| --- | --- |
| `nps_date` | NPS `lastIndexedDate`, a calendar date (`YYYY-MM-DD`). It has no time of day. |
| `first_seen_at`, `seen_at` | ISO 8601 instant when Landlog's collector first captured the alert or wording. The real change happened at or before it. Before the era 2 collector the gap can be hours. |
| `removed_at` | When the alert was found gone (era 2 only; `null` otherwise). |

## Endpoints

### `GET /api/v1/parks`
All park units: `park_code`, `name`, `designation`, `designation_group`,
`current_alerts`, `last_change_seen_at`.

### `GET /api/v1/parks/{code}`
One park: `park`, then `current` and `past` arrays of alerts (without `versions`).

### `GET /api/v1/parks/{code}/alerts/{nps_alert_id}`
One alert with every distinct wording, newest first:

```json
{
  "alert": {
    "nps_alert_id": "95C687BB-074D-4A53-B12E-CA1739FA6FC7",
    "park_code": "mora",
    "url": "https://landlog.io/parks/mora/alerts/95C687BB-074D-4A53-B12E-CA1739FA6FC7",
    "status": "posted",
    "removed_at": null,
    "first_seen_at": "2026-01-09T03:08:00.000Z",
    "version_count": 77,
    "current": { "seq": 77, "title": "…", "description": "…", "category": "Park Closure", "url": "https://www.nps.gov/…", "nps_date": "2026-12-10", "first_seen_at": "…" },
    "versions": [{ "seq": 77, "…": "…" }, { "seq": 76, "…": "…" }]
  }
}
```

Copies NPS re-dated without changing the text are not separate versions.

### `GET /api/v1/changes`
Alerts posted or edited, newest first. Query parameters (all optional):

| Parameter | Values |
| --- | --- |
| `category` | `closure`, `danger`, `caution`, `info` |
| `kind` | `posted`, `edited` |
| `park` | park code, e.g. `yose` |
| `type` | designation group, e.g. `National Park`, `National Monument` |
| `from`, `to` | calendar days `YYYY-MM-DD` (US Eastern), inclusive |
| `limit` | 1 to 200, default 50 |
| `before` | cursor; use the `next` URL from the previous page |

Each change: `id`, `kind`, `seen_at`, `park_code`, `park_name`,
`nps_alert_id`, `url`, `title`, `description`, `category`, `nps_date`.
`next` is the URL of the following page, or `null`.

### `GET /api/v1/search?q={phrase}`
Alerts with any wording containing the phrase (case-insensitive, 2 to 100
characters). Returns `query`, `total`, and up to 200 `results` (alert shape
without `versions`, plus `park_name` and `matching_versions`).

## Feeds

- RSS 2.0: `https://landlog.io/feeds/changes.xml`
- JSON Feed 1.1: `https://landlog.io/feeds/changes.json`

Both take the same filters as `/api/v1/changes` (without `before` and `limit`)
and return the latest 50 changes, e.g. `/feeds/changes.xml?park=mora` or
`/feeds/changes.xml?category=closure`.

## Older endpoints

`/api/parks`, `/api/parks/{code}/alerts`, `/api/parks/{code}/history` and
`/api/feed` predate v1. The site no longer uses them; they will be removed in a
later release.
