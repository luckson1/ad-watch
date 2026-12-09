// Starts a daily Tracker for every advertiser in watchlist.json.
// Run it again after editing the list. Already tracked targets are free.
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { trackAdvertiser } from "../src/shortsintel.js";

const list = JSON.parse(readFileSync(process.argv[2] ?? "watchlist.json", "utf8"));
const file = process.env.TRACKERS_FILE ?? "trackers.json";
const trackers = existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : {};

for (const { name, target } of list) {
  try {
    const { tracker, created } = await trackAdvertiser(target);
    trackers[tracker.id] = { name, target: tracker.target };
    console.log(`${created ? "Tracking" : "Already tracking"} ${name} (${tracker.target})`);
  } catch (err) {
    if (err.code === "advertiser_ambiguous") {
      console.log(`${name}: more than one Page matches. Use one of these ids as the target:`);
      for (const c of err.problem.candidates ?? []) console.log(`  ${JSON.stringify(c)}`);
    } else {
      console.log(`${name}: ${err.message}`);
    }
  }
}

writeFileSync(file, `${JSON.stringify(trackers, null, 2)}\n`);
console.log(`Saved ${Object.keys(trackers).length} trackers to ${file}.`);
