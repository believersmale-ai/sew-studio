// Run only against a disposable, migrated local Postgres database.
const fs = require("node:fs");
const path = require("node:path");
const assert = require("node:assert/strict");
const { randomUUID } = require("node:crypto");
const test = require("node:test");
const ts = require("typescript");
const { Pool } = require("pg");
const URL_TEST = process.env.ORDER_SAVE_TEST_DB;

test("concurrent retries recover one complete order; rollback and tenant isolation hold", { skip: !URL_TEST }, async () => {
  const url = new URL(URL_TEST);
  assert.ok(["127.0.0.1","localhost","[::1]"].includes(url.hostname) && url.pathname === "/orders_fixture");
  const pool = new Pool({ connectionString: URL_TEST });
  let context;
  const sources = new Map();
  function load(file) {
    if(sources.has(file)) return sources.get(file).exports;
    const m={exports:{}};
    sources.set(file,m);
    const code=fs.readFileSync(path.join(__dirname,"../src",file),"utf8");
    const {outputText}=ts.transpileModule(code,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS}});
    const inject = name => name === "@/lib/db/session" ? {getTenant: async()=>context}
      : name === "./pool" || name === "@/lib/db/pool" ? {getPool:()=>pool}
      : name.startsWith("@/") ? load(name.slice(2)+".ts")
      : name.startsWith(".") ? load(path.join(path.dirname(file),name)+".ts") : require(name);
    new Function("require","module","exports",outputText)(inject,m,m.exports);
    return m.exports;
  }
  async function studio() {
    const id=randomUUID(), userId=randomUUID(), customerId=randomUUID(), email=userId+"@example.test";
    await pool.query("insert into auth.users(id,email) values($1,$2)",[userId,email]);
    await pool.query("insert into public.shops(id,name,slug) values($1,'Test studio',$2)",[id,id]);
    await pool.query("insert into public.profiles(id,shop_id,role,full_name,email) values($1,$2,'madam','Test owner',$3)",[userId,id,email]);
    await pool.query("insert into public.customers(id,shop_id,name) values($1,$2,'Test customer')",[customerId,id]);
    const {DbClient}=load("lib/db/client.ts");
    const db=new DbClient("authenticated",userId); db.activeShopId=id;
    return { db, role:"madam", shopId:id, userId, customerId };
  }
  try {
    const first=await studio(), second=await studio();
    const {POST}=load("app/api/orders/reliable-save/route.ts");
    const request=(payload)=>POST(new Request("http://localhost/api/orders/reliable-save",{method:"POST",body:JSON.stringify(payload)}));
    const id=randomUUID();
    const payload={requestId:id,customerId:first.customerId,garmentDesign:"Test linen dress",orderDate:"2026-12-19",sellingPrice:320};
    context=first;
    assert.equal((await request({...payload,requestId:undefined})).status,400);
    context={...first,role:"staff"};
    assert.equal((await request(payload)).status,403);
    context=first;
    const responses=await Promise.all([request(payload),request(payload),request(payload)]);
    assert.deepEqual(responses.map(x=>x.status).sort(),[200,200,201]);
    const result=await Promise.all(responses.map(x=>x.json()));
    assert.ok(result.every(x=>x.id===id));
    assert.deepEqual(result.map(x=>x.saveOutcome).sort(),["created","recovered","recovered"]);
    const counts=()=>pool.query("select (select count(*)::int from public.orders where id=$1) orders, (select count(*)::int from public.order_cost_reconciliations where order_id=$1) snapshots",[id]).then(r=>r.rows[0]);
    assert.deepEqual(await counts(),{orders:1,snapshots:1});
    assert.equal((await request({...payload,garmentDesign:"Different dress"})).status,409);

    context=second;
    const crossStudio=await request({...payload,customerId:second.customerId});
    assert.equal(crossStudio.status,500);
    assert.equal((await crossStudio.json()).id,undefined);
    assert.deepEqual(await counts(),{orders:1,snapshots:1});

    context=first;
    const originalFailure=randomUUID();
    await pool.query("alter table public.order_cost_reconciliations add constraint fixture_force_failed_snapshot check(order_id <> '"+originalFailure+"') not valid");
    try {
      assert.equal((await request({...payload,requestId:originalFailure})).status,500);
      assert.equal((await pool.query("select id from public.orders where id=$1",[originalFailure])).rowCount,0);
    } finally {
      await pool.query("alter table public.order_cost_reconciliations drop constraint fixture_force_failed_snapshot");
    }
    assert.equal((await request({...payload,requestId:originalFailure})).status,201, "retry after rollback should create exactly once");
    assert.equal((await request({...payload,requestId:originalFailure})).status,200);
    assert.equal((await pool.query("select id from public.orders where customer_id=$1",[first.customerId])).rowCount,2, "separately started orders can have the same details");
  } finally { await pool.end(); }
});
