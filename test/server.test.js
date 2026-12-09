// End to end: a signed tracker.changed event goes in, a Slack message comes out.
// ShortsIntel and Slack are both local mocks.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { writeFileSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { sign } from "../src/verify.js";

function listen(server) {
  return new Promise((r) => server.listen(0, "127.0.0.1", () => r(`http://127.0.0.1:${server.address().port}`)));
}

test("posts a summary for a signed tracker.changed event", async () => {
  const calls = [];
  const api = createServer((req, res) => {
    calls.push(`${req.method} ${req.url} ${req.headers.authorization}`);
    res.setHeader("content-type", "application/json");
    if (req.url.startsWith("/v1/trackers/trk_1/changes")) {
      res.end(JSON.stringify({
        items: [{
          id: "cr_1", tracker_id: "trk_1", triggers: ["new_ads"],
          changes: { new_ads: { since: null, count: 1, ads: [{ id: "a1", library_id: "111", url: "https://www.facebook.com/ads/library/?id=111", variant_count: 2 }] } },
        }],
        next_cursor: null,
      }));
    } else if (req.url === "/v1/ads/meta/111") {
      res.end(JSON.stringify({ run: { id: "run_1" }, result: { ad: { id: "111", creative: { title: "Buy one get one free", format: "video" } } } }));
    } else {
      res.writeHead(404).end("{}");
    }
  });
  const slack = [];
  const slackServer = createServer((req, res) => {
    let b = "";
    req.on("data", (c) => (b += c));
    req.on("end", () => { slack.push(JSON.parse(b).text); res.end("ok"); });
  });

  const dir = mkdtempSync(join(tmpdir(), "ad-watch-"));
  writeFileSync(join(dir, "trackers.json"), JSON.stringify({ trk_1: { name: "Acme", target: "123" } }));

  process.env.SHORTSINTEL_BASE_URL = await listen(api);
  process.env.SLACK_WEBHOOK_URL = await listen(slackServer);
  process.env.SHORTSINTEL_API_KEY = "sk_test";
  process.env.SHORTSINTEL_WEBHOOK_SECRET = "whsec_test";
  process.env.TRACKERS_FILE = join(dir, "trackers.json");
  delete process.env.ANTHROPIC_API_KEY;

  const { createApp } = await import("../src/server.js");
  const app = createApp();
  const appUrl = await listen(app);

  const body = JSON.stringify({ id: "evt_1", type: "tracker.changed", tracker_id: "trk_1", change_report_id: "cr_1" });
  const post = (headers) =>
    fetch(`${appUrl}/webhooks/shortsintel`, {
      method: "POST",
      headers: { "content-type": "application/json", "x-shortsintel-event-type": "tracker.changed", "x-shortsintel-event-id": "evt_1", ...headers },
      body,
    });

  assert.equal((await post({ "x-shortsintel-signature": "t=1,v1=00" })).status, 401);
  assert.equal((await post({ "x-shortsintel-signature": sign({ secret: "whsec_test", body }) })).status, 200);
  // A retried delivery of the same event is ignored.
  assert.equal((await post({ "x-shortsintel-signature": sign({ secret: "whsec_test", body }) })).status, 200);

  for (let i = 0; i < 50 && slack.length === 0; i++) await new Promise((r) => setTimeout(r, 20));
  await new Promise((r) => setTimeout(r, 100));

  assert.equal(slack.length, 1);
  assert.match(slack[0], /^\*Acme\*: 1 new ad/);
  assert.match(slack[0], /Buy one get one free/);
  assert.ok(calls.every((c) => c.endsWith("Bearer sk_test")));

  app.close(); api.close(); slackServer.close();
});
