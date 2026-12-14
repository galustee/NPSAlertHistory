# Parks Alerts bot posts (separate dataset)

Posts from the Parks Alerts bots on Mastodon and Bluesky (run by Jon Sagara),
which post once per new NPS alert since about January 2024. Each post is
evidence that an alert existed at the time it was posted.

This is its own dataset, tagged `source = "parks_alerts_bot"`. It is never
written to Supabase and never merged into the polled NPS API data or the
Kaggle release.

```
python -I archive/bots/collect.py discover   # find the bot accounts -> bots-out/raw/accounts.json
python -I archive/bots/collect.py collect    # pull posts (resumable)
python -I archive/bots/parse.py              # -> bots-out/parks_alerts_bot_posts.{jsonl,csv}
```

Only public, unauthenticated read APIs are used (mastodon.social and
public.api.bsky.app), about one request per second with back-off on rate
limits. Nothing is posted, followed or messaged.

One row per alert post. Long alerts are posted as self-reply threads
("(1/2)", "(2/2)"); the parser joins those onto the first post, so a row is one
alert announcement. Row fields:

- source (always `parks_alerts_bot`), platform, account, post_id, post_url
- posted_at: when the bot posted (UTC); the best evidence of when NPS published the alert
- park_code (from the post's `#code` hashtag), park_name (from park-names-mapping.json),
  park_name_in_post, unit_type_tag (`nationalpark`, `nationalmonument`)
- alert_category, alert_title, alert_description, alert_url
- issued_text (as written), issued_at (UTC), issued_time_is_midnight
  (from late 2025 the "Issued" time is always 12:00 AM, i.e. a date only)
- thread_parts, text (full joined text), parse_status, parser_version, collected_file

parse_status: `ok`, `programming_note` (bot announcements, not alerts),
`orphan_continuation` (a "(2/2)" whose first part is older than the collected
window), `no_header`, `no_title`, `unknown_park_code`.
