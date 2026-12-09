// Receives ShortsIntel webhooks and posts competitor ad changes to Slack.
import { createServer } from "node:http";
import { readFileSync, existsSync } from "node:fs";
import { verifySignature } from "./verify.js";
import { getChangeReport, getMetaAd } from "./shortsintel.js";
import { buildMessage } from "./summarize.js";
import { postToSlack } from "./slack.js";

const PATH = "/webhooks/shortsintel";
const MAX_BODY_BYTES = 1_000_000;

function trackerNames() {
  const file = process.env.TRACKERS_FILE ?? "trackers.json";
  return existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : {};
}

// Deliveries are retried, so the same event can arrive twice.
// An in-memory set is enough for one process. Use Redis or a table for more.
const seen = new Set();
function firstTime(eventId) {
  if (!eventId || seen.has(eventId)) return false;
  seen.add(eventId);
  if (seen.size > 5000) seen.delete(seen.values().next().value);
  return true;
}

async function handleTrackerChanged(event) {
  const report = await getChangeReport(event.tracker_id, event.change_report_id);
  if (!report) {
    console.warn(`Change report ${event.change_report_id} not found.`);
    return;
  }
  const name = trackerNames()[event.tracker_id]?.name ?? event.tracker_id;

  // Look up the copy of a few new ads. Each lookup is paid, so cap it.
  const max = Number(process.env.MAX_AD_LOOKUPS ?? 5);
  const newAds = (report.changes.new_ads?.ads ?? []).slice(0, max);
  const ads = await Promise.all(
    newAds.map((a) =>
      getMetaAd(a.library_id).catch((err) => {
        console.warn(`Ad ${a.library_id}: ${err.message}`);
        return null;
      }),
    ),
  );

  await postToSlack(await buildMessage(name, report.changes, ads));
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on("data", (c) => {
      size += c.length;
      if (size > MAX_BODY_BYTES) {
        reject(new Error("body too large"));
        req.destroy();
      } else chunks.push(c);
    });
    req.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
    req.on("error", reject);
  });
}

export function createApp() {
  return createServer(async (req, res) => {
    if (req.method !== "POST" || req.url !== PATH) {
      res.writeHead(404).end();
      return;
    }

    let body;
    try {
      body = await readBody(req);
    } catch {
      res.writeHead(413).end();
      return;
    }

    const type = req.headers["x-shortsintel-event-type"];
    const secret = process.env.SHORTSINTEL_WEBHOOK_SECRET;

    // Registering the webhook sends a webhook.test event before you have
    // seen the secret. Accept that one event unverified while no secret is
    // set, so registration can succeed. Everything else must be signed.
    if (!secret && type === "webhook.test") {
      console.log("Test event received. Save the secret from `npm run register` in .env and restart.");
      res.writeHead(200).end();
      return;
    }

    // Verify against the raw body. Parsing and re-serialising JSON changes
    // the bytes and the signature stops matching.
    if (!verifySignature({ header: req.headers["x-shortsintel-signature"], body, secret })) {
      res.writeHead(401).end();
      return;
    }

    // Answer fast. The work happens after the response.
    res.writeHead(200).end();

    const event = JSON.parse(body);
    if (!firstTime(req.headers["x-shortsintel-event-id"] ?? event.id)) return;
    if (event.type !== "tracker.changed") return;

    try {
      await handleTrackerChanged(event);
    } catch (err) {
      console.error(`tracker.changed ${event.id}: ${err.message}`);
    }
  });
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const port = Number(process.env.PORT ?? 8787);
  createApp().listen(port, () => console.log(`ad-watch listening on http://localhost:${port}${PATH}`));
}
