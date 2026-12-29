// A disposable, explicitly named localhost database only. Exercises the real
// legacy request/approval routes, preserved additive migration and dormant Starter.
const test=require("node:test"), assert=require("node:assert/strict"), {randomUUID}=require("node:crypto");
const fs=require("node:fs"),path=require("node:path"), ts=require("typescript"), {Pool}=require("pg");
test("restored legacy plan routes preserve ledger rows and trial dates and refuse Starter",async()=>{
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
  systemAdmin={adminId,email:adminId+"@example.invalid",isSuper:true,areas:[]};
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
  const createRequest=p=>upgrade.POST(req("POST",{plan:p}));
  actor={...a,role:"staff"};assert.equal((await createRequest("pro")).status,403);
  actor=a;assert.equal((await createRequest("starter")).status,400);
  const today=new Date().toISOString().slice(0,10),future=new Date(Date.now()+30*86400000).toISOString().slice(0,10);
  const paymentBody={shopId:a.shopId,plan:"starter",amountMinor:4900,reference:randomUUID(),paidAt:today,periodStart:today,periodEnd:future};
  assert.equal((await payment.POST(req("POST",paymentBody))).status,400);
  // If any transition row was recorded before correction, it must remain in
  // its table and may not be activated by the legacy review endpoint.
  const historical=(await pool.query("insert into public.shop_plan_requests(shop_id,requested_by,requested_plan) values($1,$2,'starter') returning id",[b.shopId,b.userId])).rows[0].id;
  assert.equal((await review(historical,b.shopId)).status,409);
  assert.equal((await pool.query("select status from public.shop_plan_requests where id=$1",[historical])).rows[0].status,"pending");
  // A super-admin may explicitly decline a dormant request without deleting it.
  assert.equal((await admin.PATCH(req("PATCH",{reviewUpgrade:"decline",requestId:historical}),{params:Promise.resolve({id:b.shopId})})).status,200);
  assert.equal((await pool.query("select status from public.shop_plan_requests where id=$1",[historical])).rows[0].status,"declined");
  const historicalPayment=(await pool.query("insert into private.subscription_payments(shop_id,plan,amount_minor,currency,reference,paid_at,period_start,period_end,recorded_by) values($1,'starter',4900,'GHS',$2,now(),$3::date,$4::date,$5) returning id",[b.shopId,randomUUID(),today,future,adminId])).rows[0].id;
  const created=await createRequest("pro");assert.equal(created.status,201);const request=(await created.json()).id;
  assert.equal((await createRequest("pro")).status,409);
  assert.equal((await review(request,b.shopId)).status,409);
  const originalAdmin=systemAdmin;
  systemAdmin=null;assert.equal((await review(request)).status,401);
  systemAdmin={...originalAdmin,isSuper:false,areas:undefined};assert.equal((await review(request)).status,403);
  systemAdmin={...originalAdmin,isSuper:true,areas:undefined};assert.equal((await review(request)).status,403);
  systemAdmin={...originalAdmin,isSuper:false,areas:[]};assert.equal((await review(request)).status,403);
  systemAdmin={...originalAdmin,isSuper:false,areas:["studios"]};assert.equal((await review(request)).status,403);
  systemAdmin=originalAdmin;
  const responses=await Promise.all([review(request),review(request)]);
  assert.deepEqual(responses.map(r=>r.status).sort(),[200,409]); // legacy manual assignment
  const active=await saved();assert.equal(active.plan,"pro");assert.equal(active.subscription_payment_id,null);
  assert.deepEqual(active.trial_started_at,before.trial_started_at);assert.deepEqual(active.trial_ends_at,before.trial_ends_at);
  await pool.query("update public.shops set subscription_ends_at=now()-interval '1 second' where id=$1",[a.shopId]);
  const details=await plan.GET();assert.equal(details.status,200);const data=await details.json();
  assert.equal(data.memberCount,1);assert.equal(data.maxMembers,10);assert.equal(data.trialExpired,false);
  assert.ok(data.features.includes("orders"));assert.ok(data.features.includes("style-assist"));
  assert.deepEqual(data.plans.map(p=>p.key),["trial","pro","enterprise"]);
  assert.equal((await createRequest("pro")).status,400); // old renewal behavior, no new expiry gate
  assert.equal((await pool.query("select plan from private.subscription_payments where id=$1",[historicalPayment])).rows[0].plan,"starter");
  assert.equal((await pool.query("select count(*)::int as n from private.subscription_payments")).rows[0].n,1);
 }finally{await pool.end();}
});
