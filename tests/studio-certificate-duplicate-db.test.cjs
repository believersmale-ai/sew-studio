// Use a migrated, disposable local PostgreSQL database; never production.
const fs = require("node:fs");
const path = require("node:path");
const assert = require("node:assert/strict");
const { randomUUID } = require("node:crypto");
const test = require("node:test");
const ts = require("typescript");
const { Pool } = require("pg");
const fixtureDb = process.env.STUDIO_CERTIFICATE_TEST_DB;

test("studio certificate issuance rejects concurrent and historical duplicates", {skip:!fixtureDb}, async () => {
  const url=new URL(fixtureDb);
  assert.ok(["127.0.0.1","localhost","[::1]"].includes(url.hostname) && url.pathname==="/staff_fixture");
  const pool=new Pool({connectionString:fixtureDb});
  let tenant;
  const sources=new Map();
  function load(file) {
    if(sources.has(file)) return sources.get(file).exports;
    const m={exports:{}}; sources.set(file,m);
    const code=fs.readFileSync(path.join(__dirname,"../src",file),"utf8");
    const {outputText}=ts.transpileModule(code,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS}});
    const inject=name=>name==="@/lib/db/session"?{getTenant:async()=>tenant}
      :name==="./pool"||name==="@/lib/db/pool"?{getPool:()=>pool}
      :name.startsWith("@/")?load(name.slice(2)+".ts")
      :name.startsWith(".")?load(path.join(path.dirname(file),name)+".ts"):require(name);
    new Function("require","module","exports",outputText)(inject,m,m.exports);
    return m.exports;
  }
  async function shop() {
    const id=randomUUID();
    await pool.query("insert into public.shops(id,name,slug) values($1,'Fixture atelier',$2)",[id,id]);
    return id;
  }
  async function profile(shopId,role) {
    const id=randomUUID(),email=id+"@example.test";
    await pool.query("insert into auth.users(id,email) values($1,$2)",[id,email]);
    await pool.query("insert into public.profiles(id,shop_id,role,full_name,email) values($1,$2,$3,'Fixture user',$4)",[id,shopId,role,email]);
    return id;
  }
  try {
    const shopId=await shop(),otherShop=await shop();
    const owner=await profile(shopId,"madam"),trainee=await profile(shopId,"trainee"),otherTrainee=await profile(otherShop,"trainee");
    const {DbClient}=load("lib/db/client.ts");
    const db=new DbClient("authenticated",owner); db.activeShopId=shopId;
    const {POST}=load("app/api/certificates/route.ts");
    const request=traineeId=>POST(new Request("http://localhost/api/certificates",{method:"POST",body:JSON.stringify({traineeId,issuedById:owner})}));
    assert.equal((await request(trainee)).status,401);
    tenant={db,shopId,userId:owner,role:"madam"};
    assert.equal((await request(otherTrainee)).status,404);
    const responses=await Promise.all([request(trainee),request(trainee),request(trainee)]);
    assert.deepEqual(responses.map(r=>r.status).sort(),[200,409,409]);
    const count=()=>pool.query("select count(*)::int as n from public.certificates where shop_id=$1 and trainee_id=$2",[shopId,trainee]).then(r=>r.rows[0].n);
    assert.equal(await count(),1);
    // Simulate old records left by the prior check-then-insert implementation.
    await pool.query("insert into public.certificates(shop_id,trainee_id,issued_by_id,skills_achieved,certificate_no) values($1,$2,$3,'Fixture',$4)",[shopId,trainee,owner,"FIXTURE-"+randomUUID()]);
    const blocked=await request(trainee);
    assert.equal(blocked.status,409);
    assert.equal((await blocked.json()).error,"This trainee already has a certificate.");
    assert.equal(await count(),2,"Legacy records are left untouched");
  } finally { await pool.end(); }
});
