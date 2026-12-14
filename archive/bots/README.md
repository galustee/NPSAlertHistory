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

Output row fields: source, platform, account, post_id, post_url, posted_at (UTC),
park_code, park_name, alert_category, alert_title, alert_url, issued_text (as the
post wrote it), text (full post), parse_status, parser_version, collected_file.
