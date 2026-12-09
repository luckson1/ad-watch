// Turns a Change Report into a short Slack message.
// The facts come from the API. Claude only words them, and is optional.

export function facts(name, changes, ads = []) {
  const copyById = new Map(ads.filter(Boolean).map((ad) => [String(ad.id), ad]));
  const newAds = changes.new_ads?.ads ?? [];
  return {
    advertiser: name,
    new_ads: changes.new_ads?.count ?? 0,
    stopped_ads: changes.stopped_ads?.count ?? 0,
    removed_from_library: (changes.stopped_ads?.ads ?? []).filter((a) => a.removed_from_library).length,
    ads_with_more_variants: (changes.variant_growth ?? []).length,
    ads_in_new_countries_or_placements: (changes.new_countries_or_placements ?? []).length,
    ads_past_30_days: changes.crossed_30_days?.count ?? 0,
    refresh_burst: changes.refresh_burst ?? null,
    partial_read: Boolean(changes.truncated || changes.incomplete),
    new_ad_examples: newAds.slice(0, 5).map((a) => {
      const ad = copyById.get(String(a.library_id));
      return {
        url: a.url,
        started_at: a.started_at,
        variants: a.variant_count,
        format: ad?.creative?.format ?? ad?.media_type ?? null,
        headline: ad?.creative?.title ?? null,
        body: ad?.creative?.body?.slice(0, 400) ?? null,
        cta: ad?.creative?.cta ?? null,
        link: ad?.creative?.link_url ?? null,
      };
    }),
  };
}

export function headline(f) {
  const parts = [];
  if (f.new_ads) parts.push(`${f.new_ads} new ${f.new_ads === 1 ? "ad" : "ads"}`);
  if (f.stopped_ads) parts.push(`${f.stopped_ads} stopped`);
  if (f.ads_with_more_variants) parts.push(`${f.ads_with_more_variants} gained variants`);
  if (f.ads_in_new_countries_or_placements) parts.push(`${f.ads_in_new_countries_or_placements} reached new markets`);
  if (f.ads_past_30_days) parts.push(`${f.ads_past_30_days} passed 30 days`);
  if (f.refresh_burst) parts.push("launch burst");
  return `*${f.advertiser}*: ${parts.join(", ") || "changes"}`;
}

export function plainSummary(f) {
  const lines = [];
  if (f.refresh_burst) {
    lines.push(
      `Launched ${f.refresh_burst.new_ads} ads in one day, against a usual ${f.refresh_burst.trailing_daily_median} a day.`,
    );
  }
  if (f.ads_past_30_days) {
    lines.push(`${f.ads_past_30_days} ads are still running after 30 days. Brands rarely keep paying for an ad that loses.`);
  }
  for (const ad of f.new_ad_examples.slice(0, 3)) {
    const text = ad.headline ?? ad.body?.split("\n")[0];
    if (text) lines.push(`New: "${text.slice(0, 120)}"`);
  }
  if (f.partial_read) lines.push("Partial read: the library did not return every ad this cycle.");
  return lines.join("\n");
}

const PROMPT = `You write short Slack updates for a growth team that watches competitors' Meta ads.
Below are today's changes for one advertiser, as JSON. Write at most 3 lines:
1. What changed, in plain words.
2. What the new ads have in common (offer, angle or format), only if the copy shows it.
3. One thing worth checking.
Use only facts in the JSON. No hype, no emoji, no markdown headings.`;

export async function claudeSummary(f) {
  const key = process.env.ANTHROPIC_API_KEY;
  if (!key) return null;
  const res = await fetch(process.env.ANTHROPIC_BASE_URL ?? "https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: {
      "x-api-key": key,
      "anthropic-version": "2023-06-01",
      "content-type": "application/json",
    },
    body: JSON.stringify({
      model: process.env.CLAUDE_MODEL || "claude-haiku-5-5",
      max_tokens: 300,
      messages: [{ role: "user", content: `${PROMPT}\n\n${JSON.stringify(f, null, 2)}` }],
    }),
  });
  if (!res.ok) throw new Error(`Claude returned ${res.status}`);
  const json = await res.json();
  return json.content?.find((c) => c.type === "text")?.text?.trim() || null;
}

export async function buildMessage(name, changes, ads) {
  const f = facts(name, changes, ads);
  let body;
  try {
    body = (await claudeSummary(f)) ?? plainSummary(f);
  } catch (err) {
    console.warn(`Claude summary failed, using the plain one: ${err.message}`);
    body = plainSummary(f);
  }
  const links = f.new_ad_examples.slice(0, 3).map((a) => `<${a.url}|ad>`).join(" · ");
  return [headline(f), body, links].filter(Boolean).join("\n");
}
