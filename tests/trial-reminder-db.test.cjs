const assert = require("node:assert/strict");
const { test } = require("node:test");
const { randomUUID, randomBytes, createHash } = require("node:crypto");
const { Pool } = require("pg");
const db = new URL(process.env.TRIAL_TEST_DB), base = new URL(process.env.TRIAL_TEST_URL);
assert.equal(db.hostname, "127.0.0.1");
assert.equal(db.port, "55693");
assert.equal(db.pathname, "/sew_trial_fixture");
assert.equal(base.hostname, "127.0.0.1");
assert.equal(base.port, "35693");
const pool = new Pool({ connectionString: db.href });
const query = (sql, args = []) => pool.query(sql, args);
const one = async (sql, args = []) => (await query(sql, args)).rows[0];
async function member(shop, role = "madam") {
  const id = randomUUID(), email = id + "@example.invalid", token = randomBytes(32).toString("base64url");
  await query("INSERT INTO auth.users (id,email) values ($1,$2)", [id, email]);
  await query("INSERT INTO public.profiles (id,email,full_name,role,shop_id) VALUES ($1,$2,$3,$4,$5)",
    [id, email, "Example member", role, shop]);
  await query("INSERT INTO private.sessions (token_hash,user_id,active_shop_id,expires_at) VALUES ($1,$2,$3,now()+interval '1 day')",
    [createHash("sha256").update(token).digest("hex"), id, shop]);
  return { id, shop, token, role };
}
async function studio(hours, plan = "trial") {
  const name = "Synthetic Atelier";
  const result = await one("INSERT INTO public.shops(name,slug,plan,trial_ends_at) VALUES($1,$2,$3, now() + ($4 * interval '1 hour')) RETURNING id,plan,trial_ends_at", [name, randomUUID(), plan, hours]);
  await query("INSERT INTO public.settings(shop_id,studio_name) VALUES($1,$2)", [result.id, name]);
  return { ...await member(result.id), plan: result.plan, expiry: result.trial_ends_at };
}
async function claim(user, options = {}) {
  const res = await fetch(new URL("/api/plan/trial-reminder", base), {
    method: "POST",
    headers: {
      ...(user ? { Cookie: "sew_session=" + user.token } : {}),
      Origin: base.origin,
      ...(options.withoutHeader ? {} : { "X-Sewsiness-Trial-Reminder": "open" }),
      "Content-Type": "application/json",
    },
    body: JSON.stringify(options.body ?? {}),
  });
  const raw = await res.text();
  let value; try { value = JSON.parse(raw); } catch { value = raw; }
  return { status: res.status, value, cache: res.headers.get("cache-control"), raw };
}
async function eligibility(user) {
  const res = await fetch(new URL("/api/plan/trial-reminder", base), {
    headers: user ? { Cookie: "sew_session=" + user.token } : {},
  });
  return { status: res.status, value: await res.json(), cache: res.headers.get("cache-control") };
}
test("owner-only actual expiry, strict 14-day window, immutable plan, one claim per Ghana day across devices", async () => {
  try {
    const studioA = await studio(336, "trial");
    const secondOwner = await member(studioA.shop);
    const staff = await member(studioA.shop, "staff");
    const trainee = await member(studioA.shop, "trainee");
    const another = await studio(23.99);
    assert.equal((await claim(null)).status, 401);
    assert.equal((await eligibility(null)).status, 401);
    assert.equal((await claim(studioA, { withoutHeader: true })).status, 403);
    for (const other of [staff, trainee]) {
      const r = await claim(other);
      assert.equal(r.status, 403, r.raw);
      assert.equal(r.value.reminder, null);
      assert.deepEqual((await eligibility(other)).value,{eligible:false});
      assert.equal((await eligibility(other)).status,403);
    }
    assert.equal((await one("select count(*)::int as n from private.studio_trial_reminders")).n, 0);
    assert.deepEqual(await eligibility(studioA),{status:200,value:{eligible:true},cache:"private, no-store"});
    assert.deepEqual((await eligibility(secondOwner)).value,{eligible:true});
    assert.equal((await one("SELECT count(*)::int AS n FROM private.studio_trial_reminders")).n,0,"GET never reserves a reminder");
    const simultaneous = await Promise.all([claim(studioA), claim(secondOwner), claim(studioA)]);
    assert.ok(simultaneous.every(r => r.status === 200 && r.cache === "private, no-store"), JSON.stringify(simultaneous));
    const successes = simultaneous.filter(r => r.value.reminder);
    assert.equal(successes.length, 1);
    assert.equal(successes[0].value.reminder.daysRemaining, 14);
    assert.equal(successes[0].value.reminder.trialEndsAt, studioA.expiry.toISOString());
    assert.equal((await claim(studioA)).value.reminder, null);
    assert.deepEqual((await eligibility(studioA)).value,{eligible:false});
    const distinct = await claim(another, { body: { shopId: studioA.shop } });
    assert.equal(distinct.status, 200, distinct.raw);
    assert.equal(distinct.value.reminder.daysRemaining, 1);
    assert.equal(distinct.value.reminder.trialEndsAt, another.expiry.toISOString());
    await query("UPDATE private.studio_trial_reminders SET shown_on = ((now() AT TIME ZONE 'Africa/Accra')::date - 1) WHERE shop_id=$1", [studioA.shop]);
    assert.ok((await claim(secondOwner)).value.reminder, "The following Ghana day can claim again");
    assert.equal((await claim(studioA)).value.reminder, null);
    for (const [hours, plan] of [[336.1,"trial"], [-1,"trial"], [24,"pro"], [24,"enterprise"], [24*90,"trial"]]) {
      const user = await studio(hours, plan), result = await claim(user);
      assert.ok(result.status === 200 || (hours < 0 && result.status === 403), result.raw);
      assert.equal(result.value.reminder ?? null, null);
      assert.deepEqual((await eligibility(user)).value,{eligible:false});
      assert.equal((await one("SELECT count(*)::int AS n FROM private.studio_trial_reminders WHERE shop_id=$1", [user.shop])).n, 0);
    }
    // The runtime schema requires a finite stored expiry, but a legacy/missing
    // value or a non-expiring sentinel must not produce a reminder.
    const noExpiry = await studio(24);
    await query("UPDATE public.shops SET trial_ends_at='infinity' WHERE id=$1", [noExpiry.shop]);
    const infinite = await claim(noExpiry);
    assert.ok(infinite.status === 200 || infinite.status === 403, infinite.raw);
    assert.equal(infinite.value.reminder ?? null, null);
    assert.equal((await one("SELECT count(*)::int AS n FROM private.studio_trial_reminders WHERE shop_id=$1",[noExpiry.shop])).n,0);
    const unchanged = await one("SELECT plan,trial_ends_at FROM public.shops WHERE id=$1", [studioA.shop]);
    assert.equal(unchanged.plan, "trial");
    assert.equal(unchanged.trial_ends_at.toISOString(), studioA.expiry.toISOString());
    assert.equal((await one("SELECT count(*)::int AS n FROM public.shop_plan_requests WHERE shop_id=$1", [studioA.shop])).n, 0);
    assert.equal((await one("SELECT count(*)::int AS n FROM private.studio_trial_reminders")).n, 2);
    // Fresh isolated studio sessions for the visual browser suite. No real records.
    const fixtures = {};
    for (const name of ["phone","tablet","laptop","small"]) fixtures[name] = await studio(13 * 24 + 23);
    fixtures.ineligible = await studio(15*24);
    fixtures.expired = await studio(-1);
    fixtures.staff = await member((await studio(7*24)).shop, "staff");
    fixtures.trainee = await member((await studio(7*24)).shop, "trainee");
    fixtures.paid = await studio(7*24, "pro");
    fixtures.lastDay = await studio(23.99);
    await require("node:fs/promises").writeFile(process.env.TRIAL_FIXTURE_FILE, JSON.stringify(fixtures), { mode: 0o600 });
  } finally { await pool.end(); }
});
