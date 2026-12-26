// A disposable, explicitly named localhost database only. Exercises the real
// request/approval routes, additive migration and concurrent payment activation.
const test=require("node:test"), assert=require("node:assert/strict"), {randomUUID}=require("node:crypto");
const fs=require("node:fs"),path=require("node:path"), ts=require("typescript"), {Pool}=require("pg");
test("verified manual subscription transitions are tenant isolated, race-safe and preserve trial dates",async()=>{
 const db=process.env.SUBSCRIPTION_TRANSITION_TEST_DB;
 assert.ok(db,"Supply the dedicated isolated database URL");
 const url=new URL(db);assert.equal(url.hostname,"127.0.0.1");assert.equal(url.pathname,"/subscription_transition_test");
 const pool=new Pool({connectionString:db});let actor,systemAdmin;
 const root=path.resolve(__dirname,"../src"),mods=new Map();
 function load(file){
  if(mods.has(file))return mods.get(file).exports;
  const mod={exports:{}};mods.set(file,mod);
  const code=ts.transpileModule(fs.readFileSync(file,"utf8"),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,esModuleInterop:true}}).outputText;
  new Function("require","module","exports",code)(name=>{
   if(name==="@/lib/db/session")return{getTenant:async()=>actor,getSystemAdminSession:async()=>systemAdmin};
   if(name==="@/lib/db/pool")return{getPool:()=>pool};
   if(name==="@/lib/db/adminClient")return{};
   if(name.startsWith("@/"))return load(path.join(root,name.slice(2)+".ts"));
   if(name.startsWith("."))return load(path.resolve(path.dirname(file),name+".ts"));
   return require(name);
  },mod,mod.exports);return mod.exports;
 }
 const route=rel=>load(path.join(root,rel+".ts"));
 const req=(method,body)=>new Request("https://www.sewsiness.com/api/test",{method,headers:{"content-type":"application/json"},body:JSON.stringify(body)});
 try{
  const {migrate}=await import("../scripts/migrate.mjs");await migrate(db,()=>{});
  const adminId=randomUUID();await pool.query("insert into auth.users(id,email) values($1,$2)",[adminId,adminId+"@example.invalid"]);
  await pool.query("insert into public.system_admins(id,email,full_name,is_super) values($1,$2,'Fixture',true)",[adminId,adminId+"@example.invalid"]);
  systemAdmin={adminId,email:adminId+"@example.invalid",isSuper:true};
  async function fixture(){
   const shopId=randomUUID(),userId=randomUUID(),email=userId+"@example.invalid";
   await pool.query("insert into public.shops(id,name,slug,trial_started_at,trial_ends_at) values($1,'Fixture',$2,now()-interval '3 months 1 day',now()-interval '1 day')",[shopId,shopId]);
   await pool.query("insert into auth.users(id,email) values($1,$2)",[userId,email]);
   await pool.query("insert into public.profiles(id,shop_id,role,full_name,email) values($1,$2,'madam','Fixture',$3)",[userId,shopId,email]);return{shopId,userId,email,role:"madam"};
  }
  const a=await fixture(),b=await fixture();actor=a;
  const upgrade=route("app/api/plan/upgrade-request/route"),admin=route("app/api/admin/shops/[id]/route"),payment=route("app/api/admin/subscription-payments/route");
  const plan=route("app/api/plan/route");
  const saved=()=>pool.query("select plan,trial_started_at,trial_ends_at,subscription_ends_at,subscription_payment_id from public.shops where id=$1",[a.shopId]).then(r=>r.rows[0]);
  const before=await saved();
  const review=(id,shop=a.shopId)=>admin.PATCH(req("PATCH",{reviewUpgrade:"approve",requestId:id}),{params:Promise.resolve({id:shop})});
  const createRequest=()=>upgrade.POST(req("POST",{plan:"starter"}));
  actor={...a,role:"staff"};assert.equal((await createRequest()).status,403);
  actor=a;const created=await createRequest();assert.equal(created.status,201);const request=(await created.json()).id;
  assert.equal((await createRequest()).status,409);
  assert.equal((await review(request,b.shopId)).status,409);
  assert.equal((await review(request)).status,409); // no verified payment
  const today=new Date().toISOString().slice(0,10),future=new Date(Date.now()+30*86400000).toISOString().slice(0,10);
  const paymentBody={shopId:b.shopId,plan:"starter",amountMinor:4900,reference:randomUUID(),paidAt:today,periodStart:today,periodEnd:future};
  assert.equal((await payment.POST(req("POST",paymentBody))).status,201);
  assert.equal((await review(request)).status,409); // payment belongs to another shop
  paymentBody.shopId=a.shopId;paymentBody.reference=randomUUID();
  assert.equal((await payment.POST(req("POST",paymentBody))).status,201);
  assert.equal((await payment.POST(req("POST",paymentBody))).status,409); // duplicate reference
  systemAdmin={...systemAdmin,isSuper:false};assert.equal((await review(request)).status,403);
  systemAdmin={...systemAdmin,isSuper:true};
  const responses=await Promise.all([review(request),review(request)]);
  assert.deepEqual(responses.map(r=>r.status).sort(),[200,409]);
  const active=await saved();assert.equal(active.plan,"starter");assert.ok(active.subscription_payment_id);
  assert.deepEqual(active.trial_started_at,before.trial_started_at);assert.deepEqual(active.trial_ends_at,before.trial_ends_at);
  const details=await plan.GET();assert.equal(details.status,200);const data=await details.json();
  assert.equal(data.memberCount,1);assert.equal(data.maxMembers,5);assert.equal(data.readOnly,false);
  await pool.query("update public.shops set subscription_ends_at=now()-interval '1 second' where id=$1",[a.shopId]);
  const expired=await (await plan.GET()).json();assert.equal(expired.readOnly,true);assert.deepEqual(expired.features,[]);assert.ok(expired.viewableFeatures.includes("orders"));
  assert.equal((await createRequest()).status,201); // owner can renew after expiry
 }finally{await pool.end();}
});
