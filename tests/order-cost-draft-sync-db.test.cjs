// Run only after migrating a disposable local database. No live requests.
const test = require("node:test");
const assert = require("node:assert/strict");
const { randomUUID } = require("node:crypto");
const { Pool } = require("pg");
const db = process.env.COST_DRAFT_TEST_DB;

test("strict costing fields reject personal data and malformed amounts", async () => {
  const { parseCostDraftWrite } = await import("../src/lib/order-cost-draft-sync.ts");
  const draft = { studioId: randomUUID(), revision: null, fields: { currency: "GHS", fabric: "1.25", labour: "20", other: "", markup: null, manualPrice: null } };
  assert.ok(parseCostDraftWrite(draft));
  assert.equal(parseCostDraftWrite({ ...draft, fields: { ...draft.fields, customerId: randomUUID() } }), null);
  assert.equal(parseCostDraftWrite({ ...draft, fields: { ...draft.fields, fabric: "1\n" } }), null);
  assert.equal(parseCostDraftWrite({ ...draft, fields: { ...draft.fields, fabric: "1e6" } }), null);
  assert.equal(parseCostDraftWrite({ ...draft, fields: null }), null);
});

test("two devices get one owner draft, stale writes conflict and removed members lose access", { skip: !db }, async () => {
  const url = new URL(db);
  assert.equal(url.hostname, "127.0.0.1");
  assert.ok(["/sew_fixture_sync", "/rtw_showcase_fixture"].includes(url.pathname));
  const pool = new Pool({ connectionString: db });
  const { readCostDraft, writeCostDraft } = await import("../src/lib/order-cost-draft-sync.ts");
  async function studio(role = "madam") {
    const shop = randomUUID(), owner = randomUUID(), email = owner + "@example.invalid";
    await pool.query("insert into auth.users(id,email) values($1,$2)", [owner,email]);
    await pool.query("insert into public.shops(id,name,slug) values($1::uuid,'Fixture',($1::uuid)::text)", [shop]);
    await pool.query("insert into public.profiles(id,shop_id,role,full_name,email) values($1,$2,$3,'Fixture',$4)", [owner,shop,role,email]);
    return { shop, owner };
  }
  function as({ shop, owner }, activeShop = shop) {
    return async (sql, args) => {
      const c = await pool.connect();
      try {
        await c.query("begin; set local role authenticated");
        await c.query("select set_config('app.user_id',$1,true), set_config('app.active_shop_id',$2,true)", [owner, activeShop]);
        const { rows } = await c.query(sql, args);
        await c.query("commit");
        return rows;
      } catch (e) {
        await c.query("rollback");
        throw e;
      } finally {
        c.release();
      }
    };
  }
  try {
    const initialOrders = (await pool.query("select count(*)::int as count from public.orders")).rows[0].count;
    const a = await studio(), b = await studio(), staff = await studio("staff");
    const draft = { studioId: a.shop, revision: null, fields: { currency: "GHS", fabric: "24.50", labour: "20", other: "", markup: null, manualPrice: null } };
    assert.equal(await readCostDraft(as(a), a.shop, a.owner), null);
    const firstSaves = await Promise.all([writeCostDraft(as(a), a.shop, a.owner, draft), writeCostDraft(as(a), a.shop, a.owner, draft)]);
    assert.equal(firstSaves.filter(Boolean).length, 1);
    const phone = firstSaves.find(Boolean).draft;
    const tablet = await readCostDraft(as(a), a.shop, a.owner);
    assert.equal(tablet.revision, phone.revision);
    assert.deepEqual(tablet.fields, draft.fields);
    const updated = await writeCostDraft(as(a), a.shop, a.owner, { ...draft, revision: tablet.revision, fields: { ...draft.fields, labour: "40" } });
    assert.notEqual(updated.draft.revision, phone.revision);
    assert.equal(await writeCostDraft(as(a), a.shop, a.owner, { ...draft, revision: phone.revision }), null);
    assert.equal(await writeCostDraft(as(a), a.shop, a.owner, { ...draft, fields: null, revision: phone.revision }), null);
    assert.equal(await readCostDraft(as(b), a.shop, a.owner), null);
    assert.equal(await readCostDraft(as(a, b.shop), a.shop, a.owner), null);
    await assert.rejects(writeCostDraft(as(staff), staff.shop, staff.owner, draft), { code: "42501" });
    await pool.query("update public.studio_memberships set status='removed', removed_at=now() where shop_id=$1 and user_id=$2", [a.shop,a.owner]);
    assert.equal(await readCostDraft(as(a), a.shop, a.owner), null);
    await pool.query("update public.studio_memberships set status='active', removed_at=null where shop_id=$1 and user_id=$2", [a.shop,a.owner]);
    assert.deepEqual(await writeCostDraft(as(a), a.shop, a.owner, { ...draft, fields: null, revision: updated.draft.revision }), { draft: null });
    assert.equal(await readCostDraft(as(a), a.shop, a.owner), null);
    assert.equal((await pool.query("select count(*)::int as count from public.orders")).rows[0].count, initialOrders);
  } finally {
    await pool.end();
  }
});
