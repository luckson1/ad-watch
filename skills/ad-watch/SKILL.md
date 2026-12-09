---
name: ad-watch
description: Watch competitors' Meta ads with ad-watch. Use when the user wants to add or remove a competitor from the watch list, or asks what competitors changed in their ads recently.
---

# ad-watch

ad-watch lives in this repository. It tracks Meta advertisers through the ShortsIntel REST API and posts changes to Slack.

## Add a competitor

1. Add `{ "name": "<brand>", "target": "<Page id or Page URL>" }` to `watchlist.json`.
2. Run `npm run track`. Targets already tracked cost nothing. A new one costs 30 credits a day.
3. If it prints candidates, ask the user which Page is right, then use that id as the target.

## What changed recently

`trackers.json` maps Tracker ids to names. For each one, read the change reports:

```bash
curl -s "https://www.shortsintel.com/v1/trackers/<id>/changes?limit=7" \
  -H "Authorization: Bearer $SHORTSINTEL_API_KEY"
```

This is free. Each item has `triggers`, `changes` and `created_at`. Summarise per competitor: new ads, stopped ads, ads past 30 days, and any `refresh_burst`. Quote the ad library `url` of anything you mention. A competitor with no reports had no changes.

## Rules

- Never print `SHORTSINTEL_API_KEY` or `SHORTSINTEL_WEBHOOK_SECRET`.
- Say the cost before tracking a new advertiser.
- A long-running ad is a signal, not proof that it performs.
