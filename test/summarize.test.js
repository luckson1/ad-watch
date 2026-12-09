import { test } from "node:test";
import assert from "node:assert/strict";
import { facts, headline, plainSummary } from "../src/summarize.js";

const changes = {
  new_ads: {
    since: "2026-12-07T00:00:00Z",
    count: 2,
    ads: [
      { id: "a1", library_id: "111", url: "https://www.facebook.com/ads/library/?id=111", started_at: "2026-12-08", running: true, variant_count: 3 },
      { id: "a2", library_id: "222", url: "https://www.facebook.com/ads/library/?id=222", started_at: "2026-12-08", running: true, variant_count: 1 },
    ],
  },
  stopped_ads: { count: 1, ads: [{ id: "a3", library_id: "333", url: "u", removed_from_library: true }] },
  crossed_30_days: { count: 1, ads: [] },
};
const ads = [{ id: "111", creative: { title: "Free shipping ends Sunday", body: "Order now", format: "image" } }];

test("facts join ad copy to new ads by library id", () => {
  const f = facts("Acme", changes, ads);
  assert.equal(f.new_ads, 2);
  assert.equal(f.removed_from_library, 1);
  assert.equal(f.new_ad_examples[0].headline, "Free shipping ends Sunday");
  assert.equal(f.new_ad_examples[1].headline, null);
});

test("headline lists what tripped", () => {
  assert.equal(headline(facts("Acme", changes, ads)), "*Acme*: 2 new ads, 1 stopped, 1 passed 30 days");
});

test("plain summary quotes the new copy", () => {
  const text = plainSummary(facts("Acme", changes, ads));
  assert.match(text, /Free shipping ends Sunday/);
  assert.match(text, /after 30 days/);
});
