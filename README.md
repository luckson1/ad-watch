# ad-watch

Get a Slack message when a competitor launches, stops or scales a Meta ad.

```
*Acme*: 4 new ads, 2 stopped, 1 passed 30 days
Acme launched four ads built around "buy one, get one free", all short videos.
The ads they stopped were percent-off images from October.
Worth checking: the BOGO landing page, and whether the 30-day ad is the same offer.
<ad> · <ad> · <ad>
```

No dashboard, no database, no dependencies. Under 400 lines of Node.

## How it works

1. `npm run track` starts a daily Tracker on each advertiser in `watchlist.json`, using the [ShortsIntel API](https://www.shortsintel.com/docs). The first cycle records what is running now, so nothing is reported on day one.
2. Each day the Tracker reads the advertiser's ads in the Meta Ad Library and compares them with the day before. When something changes, ShortsIntel sends a signed `tracker.changed` webhook.
3. `src/server.js` verifies the signature, fetches the change report, looks up the copy of a few new ads, and posts a summary to Slack. If `ANTHROPIC_API_KEY` is set, Claude writes the summary. If not, you get a plain one.

What counts as a change:

| Trigger | Meaning |
| --- | --- |
| `new_ads` | Ads started since the last cycle |
| `stopped_ads` | Ads that ended, or were removed from the library |
| `variant_growth` | An ad gained creative variants |
| `new_countries_or_placements` | An ad reached new countries or placements |
| `crossed_30_days` | An ad is still running after 30 days |
| `refresh_burst` | 5+ new ads in a day, and 3x the advertiser's usual rate |

## Setup

You need Node 22.9 or later, a ShortsIntel API key, and a Slack incoming webhook URL.

```bash
git clone https://github.com/luckson1/ad-watch && cd ad-watch
cp .env.example .env               # add SHORTSINTEL_API_KEY and SLACK_WEBHOOK_URL
cp watchlist.example.json watchlist.json   # add your competitors
npm run track
```

A target is a Facebook Page id, or a Page URL that carries one. A brand name works when only one Page runs ads under it. If several do, `npm run track` prints the candidates so you can pick an id.

Start the receiver, and expose it with any tunnel while you test:

```bash
npm start
npx cloudflared tunnel --url http://localhost:8787   # or ngrok, or deploy it
npm run register -- https://<your-tunnel>/webhooks/shortsintel
```

`register` prints the signing secret once. Put it in `.env` as `SHORTSINTEL_WEBHOOK_SECRET` and restart. Until it is set, the server accepts only the `webhook.test` event that registration sends, and rejects everything else.

## Cost

Each advertiser costs 30 credits a day (one Tracker cycle). Each new-ad copy lookup costs 3 credits. `MAX_AD_LOOKUPS` caps those at 5 per change. Watching 5 competitors is about 150 credits a day plus lookups. Quiet days still run the cycle; they just send nothing.

Claude summaries use `claude-haiku-5-5` by default, a fraction of a cent each.

## Notes

- **Signature.** The header is `X-ShortsIntel-Signature: t=<unix>,v1=<hex>`, an HMAC-SHA256 of `<t>.<raw body>`. Verify against the raw bytes, not re-serialised JSON. During a secret rotation the header carries two `v1` values. Accept if either matches. See `src/verify.js`.
- **Retries.** A delivery that does not get a 2xx is retried, so the same event can arrive twice. The server dedupes on `X-ShortsIntel-Event-Id` in memory. Use a table if you run more than one instance.
- **Respond first.** The server answers 200 before it fetches anything, so slow lookups never cause a retry.
- **What it cannot see.** Meta does not publish spend or results for most ads. A long-running ad is a signal, not proof that it works.

## Use it from Claude Code

`skills/ad-watch/SKILL.md` is a Claude Code skill. Copy the folder into `.claude/skills/` and ask things like "add Acme to the ad watch" or "what did our competitors change this week?".

## Tests

```bash
npm test
```

The end-to-end test runs the server against local mocks of the ShortsIntel API and Slack.

## License

MIT
