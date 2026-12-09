// A small client for the ShortsIntel REST API (https://www.shortsintel.com/docs).
// Only the five calls ad-watch needs.

function baseUrl() {
  return (process.env.SHORTSINTEL_BASE_URL ?? "https://www.shortsintel.com").replace(/\/+$/, "");
}

export class ApiError extends Error {
  constructor(status, problem, fallback) {
    super(problem?.detail ?? problem?.title ?? fallback);
    this.status = status;
    this.code = problem?.code ?? null;
    this.problem = problem;
  }
}

async function call(method, path, body) {
  const key = process.env.SHORTSINTEL_API_KEY;
  if (!key) throw new Error("SHORTSINTEL_API_KEY is not set.");

  const res = await fetch(`${baseUrl()}/v1${path}`, {
    method,
    headers: {
      Authorization: `Bearer ${key}`,
      ...(body ? { "Content-Type": "application/json" } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let json = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    // Not JSON. Keep the text for the error message.
  }
  if (!res.ok) throw new ApiError(res.status, json, `${method} ${path} returned ${res.status}`);
  return json;
}

/** Starts a daily Tracker on a Meta advertiser. The first cycle sets the baseline. */
export function trackAdvertiser(target) {
  return call("POST", "/trackers", { kind: "advertiser", platform: "meta", target });
}

/** Registers the receiver. The response holds the signing secret, once. */
export function registerWebhook(url, description) {
  return call("POST", "/webhooks", { url, description });
}

/** One Change Report. Reports are listed newest first, so it is on page one. */
export async function getChangeReport(trackerId, reportId) {
  const page = await call("GET", `/trackers/${encodeURIComponent(trackerId)}/changes?limit=10`);
  return page.items.find((r) => r.id === reportId) ?? null;
}

/** One Meta ad with its copy. Paid: one lookup per call. */
export async function getMetaAd(libraryId) {
  const res = await call("GET", `/ads/meta/${encodeURIComponent(libraryId)}`);
  return res.result?.ad ?? res.ad ?? null;
}
