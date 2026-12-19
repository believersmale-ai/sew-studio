const assert = require("node:assert/strict");
const test = require("node:test");
const { readFileSync } = require("node:fs");
const { join } = require("node:path");
const ts = require("typescript");

const source = readFileSync(join(__dirname, "../src/lib/studio-entry.ts"), "utf8");
const js = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText;
const entry = {};
new Function("exports", js)(entry);
const { getStudioEntry, studioRegistrationHref } = entry;

test("studio sign-up links preserve the destination and other parameters", () => {
  assert.equal(studioRegistrationHref("/app"), "/app?mode=register");
  assert.equal(studioRegistrationHref("https://studio.example/app?ref=home&mode=login#start"), "https://studio.example/app?ref=home&mode=register#start");
  assert.equal(studioRegistrationHref("#start"), "/app?mode=register");
  assert.equal(studioRegistrationHref("mailto:owner@example.com"), "/app?mode=register");
});

test("studio sign-up skips the intro but ordinary app sign-in keeps it", () => {
  assert.deepEqual(getStudioEntry("/app", "?mode=register"), { mode: "register", showIntro: false });
  assert.deepEqual(getStudioEntry("/studio", "?mode=register"), { mode: "register", showIntro: false });
  assert.deepEqual(getStudioEntry("/app/", "?ref=footer"), { mode: "login", showIntro: true });
  assert.deepEqual(getStudioEntry("/studio", "?mode=unknown"), { mode: "login", showIntro: false });
});
