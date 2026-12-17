import test from "node:test";
import assert from "node:assert/strict";
import { resolveMenuAvailability, MENU_DEFINITIONS, ACADEMY_MENU_KEYS } from "../src/lib/menu-config.ts";

test("a studio without Academy can browse outlines; operational Academy tools stay disabled", () => {
  const result = resolveMenuAvailability(new Map(), false);
  assert.equal(result.modes.curriculum, "academy-outline");
  assert.equal(result.enabled.curriculum, true);
  for (const key of ACADEMY_MENU_KEYS.filter(k=>k!=="curriculum")) {
    assert.equal(result.modes[key],"academy-disabled"); assert.equal(result.enabled[key],false);
  }
  for (const {key} of MENU_DEFINITIONS.filter(m=>!ACADEMY_MENU_KEYS.includes(m.key))) assert.equal(result.enabled[key],true);
});
test("explicit platform disable wins and cannot be overridden by Academy eligibility", () => {
  const flags = new Map([["curriculum",false],["orders",false]]);
  for (const academy of [true,false]) {
    const result = resolveMenuAvailability(flags, academy);
    assert.equal(result.enabled.curriculum,false);
    assert.equal(result.modes.curriculum,"platform-disabled");
    assert.equal(result.enabled.orders,false);
    assert.equal(result.modes.orders,"platform-disabled");
  }
});
test("eligible studios retain all operational tools and paid-until metadata", () => {
  const expiry = "2030-01-01T00:00:00.000Z";
  const r = resolveMenuAvailability(new Map(), true, expiry);
  for (const {key} of MENU_DEFINITIONS) assert.equal(r.modes[key],"available");
  assert.equal(r.academyPaidUntil,expiry);
});
