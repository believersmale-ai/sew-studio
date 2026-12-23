const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const ts = require("typescript");

// Exercise request routes and recovery implementation. Mail and database are
// synthetic; this test never contacts a provider or opens a network connection.
function runModule(path, deps) {
  const { outputText } = ts.transpileModule(fs.readFileSync(path, "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  });
  const mod = { exports: {} };
  new Function("require", "module", "exports", outputText)((name) => (
    Object.hasOwn(deps, name) ? deps[name] : require(name)
  ), mod, mod.exports);
  return mod.exports;
}

const admin = "00000000-0000-4000-8000-000000000001";
const shop = "00000000-0000-4000-8000-000000000002";
const user = "00000000-0000-4000-8000-000000000003";
const address = "fixture@example.invalid";
const origin = "https://www.sewsiness.com";
function request(path, data, requestOrigin = origin) {
  return new Request(origin + path, { method: "POST", headers: { origin: requestOrigin, "content-type": "application/json" }, body: JSON.stringify(data) });
}
function fixture() {
  let session = { adminId: admin, isSuper: true }, account = { id: user, email: address };
  let limited = false, accepted = true, newerCredential = false, expired = false, proof, writes = [], sent = [];
  const pool = { connect: async () => ({
    release() {},
    async query(sql, args = []) {
      if (sql.startsWith("select id from public.system_admins")) return { rowCount: 1 };
      if (sql.startsWith("select u.id")) return { rows: account && args[0] === user && args[1] === shop ? [account] : [] };
      if (sql.startsWith("select\n")) return { rows: [{ actor_limited: false, target_limited: limited, cooling_down: false }] };
      if (sql.startsWith("insert into private.platform_studio_recoveries")) { proof = { user_id: args[1], shop_id: args[2], actor_id: args[3], email_at_issue: args[4], key: args[0], used: false }; }
      if (sql.startsWith("select user_id,shop_id")) return { rows: !expired && proof?.key === args[0] && !proof.used ? [proof] : [] };
      if (sql.startsWith("update private.platform_studio_recoveries set used_at") && sql.includes("returning")) {
        if (!proof || proof.key !== args[0] || proof.used || expired || newerCredential) return { rowCount: 0 };
        proof.used = true; return { rowCount: 1 };
      }
      if (sql.startsWith("update private.platform_studio_recoveries set used_at") && sql.includes("token_hash")) { if (proof?.key === args[0]) proof.used = true; }
      if (/^(update|delete from) private\.(credentials|sessions|password_resets)/.test(sql)) writes.push([sql,args]);
      return { rowCount: 1, rows: [] };
    },
  }) };
  const lib = runModule("src/lib/db/platform-studio-recovery.ts", {
    "./pool": { getPool: () => pool }, "../mailer": { sendEmailDetailed: async (msg) => { sent.push(msg); return { ok: accepted }; } },
    "@node-rs/argon2": { hash: async () => "synthetic-hash" },
  });
  const isInvitationOriginAllowed = (req) => req.headers.get("origin") === origin;
  const issue = runModule("src/app/api/admin/shops/[id]/password-recovery/route.ts", {
    "@/lib/db/session": { getSystemAdminSession: async () => session }, "@/lib/db/platform-studio-recovery": lib, "@/lib/invitation-origin": { isInvitationOriginAllowed },
  });
  const redeem = runModule("src/app/api/auth/assisted-password-reset/route.ts", {
    "@/lib/db/platform-studio-recovery": lib, "@/lib/invitation-origin": { isInvitationOriginAllowed },
  });
  return {
    issue: (data = {}, requestOrigin = origin, id = shop) => issue.POST(request("/api/admin/shops/id/password-recovery", { memberId: user, expectedEmail: address, ...data }, requestOrigin), { params: Promise.resolve({ id }) }),
    redeem: (data, requestOrigin = origin) => redeem.POST(request("/api/auth/assisted-password-reset", data, requestOrigin)),
    code: () => sent.at(-1).body.match(/#code=([\w-]{43})/)[1],
    proof: () => proof, writes, sent,
    setSession: (value) => { session = value; }, setAccount: (value) => { account = value; },
    limit: () => { limited = true; }, rejectMail: () => { accepted = false; },
    expire: () => { expired = true; }, changeCredential: () => { newerCredential = true; },
  };
}

test("admin route refuses wrong origin, missing access, wrong email, and wrong studio", async () => {
  const a = fixture();
  assert.equal((await a.issue({}, "https://outside.example.invalid")).status, 403);
  a.setSession(null); assert.equal((await a.issue()).status, 401);
  a.setSession({ adminId: admin, isSuper: false }); assert.equal((await a.issue()).status, 403);
  a.setSession({ adminId: admin, isSuper: true });
  assert.equal((await a.issue({ expectedEmail: "other@example.invalid" })).status, 409);
  assert.equal((await a.issue({}, origin, user)).status, 409);
  a.limit(); assert.equal((await a.issue()).status, 429);
  assert.equal(a.sent.length, 0);
  assert.equal(a.writes.length, 0);
});

test("issuance does not change credentials; mailbox holder redeems once", async () => {
  const a = fixture();
  const response = await a.issue({ to: "ignored@example.invalid" });
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { ok: true });
  assert.equal(a.sent[0].to, address);
  assert.equal(a.writes.length, 0);
  const code = a.code();
  assert.notEqual(a.proof().key, code);
  assert.match(a.sent[0].body, /https:\/\/www\.sewsiness\.com\/reset-password\?assisted=1#code=/);
  assert.equal((await a.redeem({ code, password: "short" })).status, 400);
  assert.equal((await a.redeem({ code, password: "new-password" }, "https://outside.example.invalid")).status, 403);
  assert.equal((await a.redeem({ code, password: "new-password" })).status, 200);
  assert.equal(a.writes.length, 3);
  assert.ok(a.writes.every(([,args]) => args[0] === user));
  assert.equal((await a.redeem({ code, password: "second-password" })).status, 400);
  assert.equal(a.writes.length, 3);
});

test("unconfirmed mail, expired challenge, changed email or newer password cannot reset", async () => {
  for (const scenario of ["mail", "expired", "email", "credential"]) {
    const a = fixture();
    if (scenario === "mail") a.rejectMail();
    assert.equal((await a.issue()).status, scenario === "mail" ? 502 : 200);
    if (scenario === "expired") a.expire();
    if (scenario === "email") a.setAccount({ id: user, email: "changed@example.invalid" });
    if (scenario === "credential") a.changeCredential();
    assert.equal((await a.redeem({ code: a.code(), password: "new-password" })).status, 400, scenario);
    assert.equal(a.writes.length, 0);
  }
});

test("self-service recovery requires explicit confirmation without scanner consumption", async () => {
  const prior = process.env.NODE_ENV;
  process.env.NODE_ENV = "production";
  let redeemed = [];
  const valid = "A".repeat(43);
  const links = runModule("src/lib/public-links.ts", {});
  const confirmation = runModule("src/lib/email-confirmation.ts", {"@/lib/public-links":links});
  const cb = runModule("src/app/auth/callback/route.ts", {
    "next/server": { NextResponse: { redirect: (url,status=307) => new Response(null, { status, headers: { location: String(url) } }) } },
    "@/lib/db/requestClient": { createRequestClient: async () => ({ auth: { exchangeCodeForSession: async (code) => { redeemed.push(code); return { error: code === valid && redeemed.length === 1 ? null : new Error("expired") }; } } }) },
    "@/lib/public-links":links,"@/lib/email-confirmation":confirmation,
  });
  try {
    const make = (next, code, headers = {}) => {
      const url = new URL("https://localhost:8080/auth/callback");
      url.searchParams.set("next", next);
      if (code) url.searchParams.set("code", code);
      return new Request(url, { headers });
    };
    let response = await cb.GET(make("/reset-password", valid, { "x-forwarded-host": "www.sewsiness.com" }));
    assert.equal(response.status,200);
    assert.equal(response.headers.get("cache-control"), "no-store");
    assert.equal(response.headers.get("referrer-policy"), "no-referrer");
    assert.match(await response.text(),/Continue to reset password/);
    response = await cb.GET(make("//untrusted.example.invalid", valid, { "x-forwarded-host": "www.sewsiness.com" }));
    assert.equal(response.status,200);
    assert.deepEqual(redeemed, [],"GET cannot use a credential");
    response = await cb.GET(make("/reset-password", "invalid-fixture", { host: "sewsiness.com" }));
    assert.equal(response.headers.get("location"), "https://sewsiness.com/reset-password?error=invalid_link");
    response = await cb.GET(make("/reset-password", null, { "x-forwarded-host": "untrusted.example.invalid" }));
    assert.equal(response.headers.get("location"), "https://www.sewsiness.com/reset-password?error=invalid_link");
    const post = (origin,site) => new Request("https://localhost:8080/auth/callback",{method:"POST",headers:{origin,"sec-fetch-site":site,"x-forwarded-host":"www.sewsiness.com"},body:new URLSearchParams({code:valid,next:"https://untrusted.example.invalid"})});
    assert.equal((await cb.POST(post("https://untrusted.example.invalid","cross-site"))).status,403);
    assert.equal((await cb.POST(post("null","cross-site"))).status,403);
    assert.deepEqual(redeemed,[]);
    response=await cb.POST(post("null","same-origin"));
    assert.equal(response.status,303);
    assert.equal(response.headers.get("location"),"https://www.sewsiness.com/reset-password");
    assert.deepEqual(redeemed,[valid]);
    response=await cb.POST(post(origin,"same-origin"));
    assert.equal(response.headers.get("location"),"https://www.sewsiness.com/reset-password?error=invalid_link");
  } finally {
    if (prior === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = prior;
  }
});
