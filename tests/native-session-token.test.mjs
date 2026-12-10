import test from "node:test";
import assert from "node:assert/strict";
import { issueNativeToken, digestNativeToken, NATIVE_ACCESS_TTL_MS, NATIVE_REFRESH_TTL_MS } from "../src/lib/native/session-token.ts";

test("opaque credentials are unique and only digests are used for lookup", () => {
  const a = issueNativeToken("access", 0);
  const b = issueNativeToken("access", 0);
  assert.notEqual(a.token, b.token);
  assert.match(a.digest, /^[a-f0-9]{64}$/);
  assert.equal(digestNativeToken(a.token, "access"), a.digest);
  assert.equal(a.expiresAt.getTime(), NATIVE_ACCESS_TTL_MS);
});
test("refresh credentials have separate format and lifetime", () => {
  const r = issueNativeToken("refresh", 0);
  assert.equal(r.expiresAt.getTime(), NATIVE_REFRESH_TTL_MS);
  assert.equal(digestNativeToken(r.token, "access"), null);
  assert.equal(digestNativeToken(r.token, "refresh"), r.digest);
  for (const invalid of [null, "", "sna_bad", {}, "sna_" + "a".repeat(44)]) assert.equal(digestNativeToken(invalid, "access"), null);
});
