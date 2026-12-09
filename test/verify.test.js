import { test } from "node:test";
import assert from "node:assert/strict";
import { verifySignature, sign } from "../src/verify.js";

const secret = "whsec_test";
const body = '{"id":"evt_1","type":"tracker.changed"}';
const now = 1_800_000_000;

test("accepts a valid signature", () => {
  const header = sign({ secret, body, timestamp: now });
  assert.equal(verifySignature({ header, body, secret, now }), true);
});

test("rejects a changed body", () => {
  const header = sign({ secret, body, timestamp: now });
  assert.equal(verifySignature({ header, body: body.replace("1", "2"), secret, now }), false);
});

test("rejects the wrong secret", () => {
  const header = sign({ secret: "whsec_other", body, timestamp: now });
  assert.equal(verifySignature({ header, body, secret, now }), false);
});

test("rejects an old timestamp", () => {
  const header = sign({ secret, body, timestamp: now - 301 });
  assert.equal(verifySignature({ header, body, secret, now }), false);
});

test("accepts either signature during a secret rotation", () => {
  const fresh = sign({ secret: "whsec_new", body, timestamp: now }).split(",")[1];
  const old = sign({ secret, body, timestamp: now }).split(",")[1];
  const header = `t=${now},${fresh},${old}`;
  assert.equal(verifySignature({ header, body, secret, now }), true);
});

test("rejects malformed headers", () => {
  for (const header of [undefined, "", "t=abc,v1=00", `t=${now}`, "v1=00", `t=${now},v1=zz`]) {
    assert.equal(verifySignature({ header, body, secret, now }), false);
  }
});
