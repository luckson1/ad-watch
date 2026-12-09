// Checks the X-ShortsIntel-Signature header.
// Format: t=<unix seconds>,v1=<hex HMAC-SHA256 of "<t>.<raw body>">
// During a secret rotation the header carries two v1 values. Any match passes.
import { createHmac, timingSafeEqual } from "node:crypto";

export const TOLERANCE_SECONDS = 300;

export function verifySignature({
  header,
  body,
  secret,
  now = Math.floor(Date.now() / 1000),
  tolerance = TOLERANCE_SECONDS,
}) {
  if (!header || !secret) return false;

  let timestamp = null;
  const signatures = [];
  for (const part of header.split(",")) {
    const i = part.indexOf("=");
    if (i < 1) continue;
    const key = part.slice(0, i).trim();
    const value = part.slice(i + 1).trim();
    if (key === "t") timestamp = Number(value);
    else if (key === "v1" && value) signatures.push(value);
  }

  if (!Number.isInteger(timestamp) || timestamp <= 0) return false;
  if (signatures.length === 0) return false;
  // The timestamp is signed, so an old delivery cannot be replayed.
  if (Math.abs(now - timestamp) > tolerance) return false;

  const expected = Buffer.from(
    createHmac("sha256", secret).update(`${timestamp}.${body}`, "utf8").digest("hex"),
    "hex",
  );
  return signatures.some((sig) => {
    const got = Buffer.from(sig, "hex");
    return got.length === expected.length && timingSafeEqual(got, expected);
  });
}

export function sign({ secret, body, timestamp = Math.floor(Date.now() / 1000) }) {
  const v1 = createHmac("sha256", secret).update(`${timestamp}.${body}`, "utf8").digest("hex");
  return `t=${timestamp},v1=${v1}`;
}
