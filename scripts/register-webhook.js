// Registers your public receiver URL with ShortsIntel.
// Usage: npm run register -- https://your-host.example.com/webhooks/shortsintel
import { registerWebhook } from "../src/shortsintel.js";

const url = process.argv[2];
if (!url) {
  console.error("Usage: npm run register -- https://your-host/webhooks/shortsintel");
  process.exit(1);
}

const { webhook, secret, test_delivery } = await registerWebhook(url, "ad-watch");
console.log(`Webhook ${webhook.id}: ${webhook.status}`);
if (webhook.status !== "active") {
  console.log("The test event did not get a 2xx. Is the server running and reachable?");
  console.log(JSON.stringify(test_delivery, null, 2));
}
console.log("\nThis secret is shown once. Put it in .env as SHORTSINTEL_WEBHOOK_SECRET:\n");
console.log(secret);
