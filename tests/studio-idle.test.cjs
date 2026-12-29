const assert = require("node:assert/strict");
const test = require("node:test");
const fs = require("node:fs");
const vm = require("node:vm");
const ts = require("typescript");

function load(path, imports, globals = {}) {
  const { outputText } = ts.transpileModule(fs.readFileSync(require.resolve(path), "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS },
  });
  const exports = {};
  vm.runInNewContext(outputText, {
    exports, require: name => {
      assert.ok(name in imports, "Unexpected import " + name);
      return imports[name];
    },
    ...globals,
  });
  return exports;
}

function eventTarget() {
  const listeners = new Map();
  return {
    addEventListener: (name, callback) => listeners.set(name, callback),
    removeEventListener: name => listeners.delete(name),
    fire: (name, event = {}) => listeners.get(name)?.(event),
  };
}
const policy = load("../src/lib/studio-idle.ts", {});
const { STUDIO_IDLE_MS: idle, STUDIO_IDLE_WARNING_MS: warn } = policy;

function fixture(responseStatus = 204) {
  let time = 0, tick, cleanup;
  const window = eventTarget(), document = eventTarget();
  document.visibilityState = "visible";
  window.setInterval = handler => { tick = handler; return 1; };
  window.clearInterval = () => { tick = undefined; };
  const calls = { logout: [], notices: [], warnings: [], requests: [] };
  const hook = load("../src/hooks/useIdleLogout.ts", {
    react: { useEffect: effect => { cleanup = effect(); } },
    sonner: { toast: {
      warning: (msg) => { calls.warnings.push(msg); return 1; },
      info: (msg) => calls.notices.push(msg),
      dismiss: () => {},
    } },
    "@/stores/auth": { useAuth: { getState: () => ({ logout: reason => { calls.logout.push(reason); return Promise.resolve(); } }) } },
    "@/lib/studio-idle": policy,
  }, {
    window, document, Date: { now: () => time }, AbortController,
    fetch: async (_path, init) => { calls.requests.push(init.headers["X-Sewsiness-Studio"]); return { status: responseStatus }; },
  });
  hook.useIdleLogout(true);
  return {
    calls, window, document,
    setTime: value => { time = value; },
    tick: () => tick?.(),
    stop: () => cleanup?.(),
  };
}

test("warns once and signs out when the app returns after a suspended timer", async () => {
  const f = fixture();
  await Promise.resolve();
  f.setTime(idle - warn);
  f.tick();
  f.tick();
  assert.equal(f.calls.warnings.length, 1);
  f.document.visibilityState = "hidden";
  f.document.fire("visibilitychange");
  f.setTime(idle + 1);
  f.document.visibilityState = "visible";
  f.document.fire("visibilitychange");
  f.window.fire("pointerdown", { isTrusted: true });
  f.tick();
  assert.deepEqual(f.calls.logout, ["idle"]);
  assert.deepEqual(f.calls.requests, ["start"]);
  f.stop();
});

test("trusted touch extends the deadline while synthetic clicks do not", async () => {
  const f = fixture();
  await new Promise(setImmediate);
  f.setTime(idle - 60_000);
  f.window.fire("touchstart", { isTrusted: true });
  f.setTime(idle);
  f.tick();
  assert.deepEqual(f.calls.logout, []);
  assert.deepEqual(f.calls.requests, ["start", "interaction"]);
  f.setTime(2 * idle - 60_001);
  f.window.fire("click", { isTrusted: false });
  f.setTime(2 * idle - 60_000);
  f.tick();
  assert.deepEqual(f.calls.logout, ["idle"]);
  f.stop();
});

test("expires even while hidden if timers still run, and a rejected session locks immediately", async () => {
  const background = fixture();
  background.document.visibilityState = "hidden";
  background.setTime(idle);
  background.tick();
  assert.deepEqual(background.calls.logout, ["idle"]);
  background.stop();
  const rejected = fixture(401);
  await new Promise(setImmediate);
  assert.deepEqual(rejected.calls.logout, ["idle"]);
  rejected.stop();
});
