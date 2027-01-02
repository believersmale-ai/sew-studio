const { test } = require("node:test");
const assert = require("node:assert/strict");
const { spawnSync } = require("node:child_process");
const path = require("node:path");
const config = path.resolve(__dirname, "../capacitor.config.js");
function load(url, release = "", prototype = "", pilot = "") {
  return spawnSync(process.execPath, ["-e", "console.log(JSON.stringify(require(process.argv[1])))", config], {
    encoding: "utf8", env: { ...process.env, APP_URL: url, SEW_NATIVE_RELEASE: release, SEW_NATIVE_PROTOTYPE: prototype, SEW_NATIVE_PILOT: pilot }
  });
}
test("preserves app identity and dedicated studio entry", () => {
  const result = load("https://app.sewsiness.com");
  assert.equal(result.status, 0, result.stderr);
  const c = JSON.parse(result.stdout);
  assert.equal(c.appId, "com.sewsiness.app");
  assert.equal(c.server.url, "https://app.sewsiness.com/app");
  assert.deepEqual(c.server.allowNavigation, []);
  assert.equal(c.android.allowMixedContent, false);
});
test("supports same-domain app and legacy entry", () => {
  for (const url of ["https://www.sewsiness.com/app", "https://www.sewsiness.com/studio"]) {
    const result = load(url);
    assert.equal(result.status, 0, result.stderr);
    assert.equal(JSON.parse(result.stdout).server.url, "https://www.sewsiness.com/app");
  }
});
test("rejects insecure and malformed entry URLs", () => {
  for (const url of ["", "http://app.sewsiness.com", "https://user:pass@app.sewsiness.com", "https://app.sewsiness.com/shop", "https://app.sewsiness.com/?token=x", "https://app.sewsiness.com/#fragment"]) {
    assert.notEqual(load(url).status, 0, url);
  }
});
test("tested native packaging uses a local entry and has no remote navigation privileges", () => {
  const built = load("https://www.sewsiness.com/app", "", "1");
  assert.equal(built.status, 0, built.stderr);
  const config = JSON.parse(built.stdout);
  assert.equal(config.webDir, "prototype");
  assert.equal(config.server.url, undefined);
  assert.equal(config.server.errorPath, undefined);
  assert.deepEqual(config.server.allowNavigation, []);
  assert.equal(config.android.allowMixedContent, false);
});
test("blocks unreviewed production releases of both clients", () => {
  assert.notEqual(load("https://app.sewsiness.com", "1").status, 0);
  assert.notEqual(load("https://app.sewsiness.com", "1", "1").status, 0);
});

test("customer pilot requires the local client and keeps the production guard", () => {
  const url = "https://www.sewsiness.com/app";
  assert.notEqual(load(url, "", "", "1").status, 0);
  const built = load(url, "", "1", "1");
  assert.equal(built.status, 0, built.stderr);
  const config = JSON.parse(built.stdout);
  assert.equal(config.webDir, "pilot-client");
  assert.equal(config.server.url, undefined);
  assert.deepEqual(config.server.allowNavigation, []);
  assert.notEqual(load(url, "1", "1", "1").status, 0);
});
