const test=require("node:test"),assert=require("node:assert/strict"),ts=require("typescript"),fs=require("node:fs");
function load(file,deps={}){
 const code=ts.transpileModule(fs.readFileSync(file,"utf8"),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
 const mod={exports:{}};
 new Function("require","module","exports",code)(name=>Object.hasOwn(deps,name)?deps[name]:require(name),mod,mod.exports);
 return mod.exports;
}
const menu=load("src/lib/menu-config.ts"),trial=load("src/lib/studio-trial.ts");
const plans=load("src/lib/plans.ts",{"@/lib/menu-config":menu,"@/lib/studio-trial":trial});
const now=new Date("2027-03-28T00:00:00.500Z");
test("legacy trial remains writable to exact expiry, then view-only without data loss",()=>{
 const expiry=new Date(now);
 const before=plans.getPlanEntitlements("trial",expiry,new Date(now.getTime()-1));
 assert.equal(before.features.length,menu.MENU_DEFINITIONS.length);
 assert.equal(before.maxMembers,null);
 const after=plans.getPlanEntitlements("trial",expiry,now);
 assert.equal(after.trialExpired,true);assert.equal(after.features.length,0);
 assert.equal(after.viewableFeatures.length,before.features.length);
});
test("only Trial, Pro and Enterprise are offered; paid coverage is not enforced before approval",()=>{
 assert.deepEqual(Object.keys(plans.PLANS),["trial","pro","enterprise"]);
 assert.equal(plans.normalizePlan("starter"),"trial");
 assert.equal(plans.requiredPlanForFeature("orders"),"pro");
 const pro=plans.getPlanEntitlements("pro",null,now,new Date(now.getTime()+1000),new Date(now.getTime()-1));
 assert.equal(pro.maxMembers,10);assert.ok(pro.canWrite("style-assist"));assert.equal(pro.trialExpired,false);
 assert.ok(pro.canWrite("orders"));assert.equal("subscriptionExpired" in pro,false);
 const enterprise=plans.getPlanEntitlements("enterprise",null,now,null,new Date(now.getTime()-1));
 assert.equal(enterprise.features.length,menu.MENU_DEFINITIONS.length);assert.equal(enterprise.maxMembers,null);
 const studio=fs.readFileSync("src/views/PlanSettingsPanel.tsx","utf8"),admin=fs.readFileSync("src/app/admin/AdminPortalClient.tsx","utf8"),payment=fs.readFileSync("src/app/admin/SubscriptionPayments.tsx","utf8");
 assert.doesNotMatch(studio,/Choose Starter|request.*renewal|subscriptionExpires/i);
 assert.doesNotMatch(admin+payment,/<option value="starter">/);
});
test("actual proxy keeps expired trial writes paused, previous paid studios writable and role checks enforced",async()=>{
 let shop={plan:"trial",trial_ends_at:"2000-01-01T00:00:00Z",subscription_ends_at:"2000-01-01T00:00:00Z",role:"madam",academy_enabled:true,academy_paid_until:null};
 let role={view:true,edit:true};
 const {proxy}=load("src/proxy.ts",{
  "@/lib/db/pool":{getPool:()=>({query:async(sql)=>({rows:sql.includes("private.sessions")?[shop]:[]})})},
  "@/lib/db/studio-session-idle":{studioSessionNotIdle:()=>"true"},
  "@/lib/menu-config":menu,"@/lib/plans":plans,
  "@/lib/role-access.server":{effectiveAccess:async()=>role},
  "@/lib/admin-access":{adminAreaForPath:()=>null,adminHasArea:()=>true},
  "@/lib/pilot-feedback-gate":load("src/lib/pilot-feedback-gate.ts"),
 });
 const req=(pathname,method="POST")=>proxy({nextUrl:new URL(pathname,"https://fixture.test"),method,cookies:{get:()=>({value:"test"})}});
 for(const p of ["/api/orders","/api/measurements","/api/financial-house/expenses","/api/design-plans","/api/style-assist","/api/quotes"]){assert.equal((await req(p)).status,403,p);assert.equal((await req(p,"GET")).status,200,p);}
 assert.equal((await req("/api/plan/upgrade-request")).status,200);
 shop={...shop,plan:"pro"};
 assert.equal((await req("/api/orders")).status,200);assert.equal((await req("/api/style-assist")).status,200);assert.equal((await req("/api/quotes")).status,200);
 role={view:true,edit:false};assert.equal((await req("/api/orders")).status,403);assert.equal((await req("/api/orders","GET")).status,200);
});

test("synthetic feedback routes reject production flag before authentication or database access",async()=>{
 const {proxy}=load("src/proxy.ts",{
  "@/lib/db/pool":{getPool:()=>{throw Error("database must not be accessed");}},
  "@/lib/db/studio-session-idle":{studioSessionNotIdle:()=>"true"},
  "@/lib/menu-config":menu,"@/lib/plans":plans,
  "@/lib/role-access.server":{effectiveAccess:async()=>{throw Error("role checks must not be reached");}},
  "@/lib/admin-access":{adminAreaForPath:()=>{throw Error("admin session must not be checked");},adminHasArea:()=>false},
  "@/lib/pilot-feedback-gate":load("src/lib/pilot-feedback-gate.ts"),
 });
 const previousNode=process.env.NODE_ENV,previousFlag=process.env.SEW_SYNTHETIC_FEEDBACK_LAB;
 try{
  for(const [node,flag] of [["production","1"],["development",undefined]]){
   process.env.NODE_ENV=node;
   if(flag===undefined)delete process.env.SEW_SYNTHETIC_FEEDBACK_LAB;else process.env.SEW_SYNTHETIC_FEEDBACK_LAB=flag;
   for(const pathname of ["/admin/pilot-feedback","/api/admin/pilot-feedback"]){
    const result=await proxy({nextUrl:new URL(pathname,"https://fixture.test"),method:"GET",cookies:{get:()=>{throw Error("session must not be checked");}}});
    assert.equal(result.status,404,pathname);assert.match(result.headers.get("cache-control"),/no-store/);
   }
  }
 }finally{
  if(previousNode===undefined)delete process.env.NODE_ENV;else process.env.NODE_ENV=previousNode;
  if(previousFlag===undefined)delete process.env.SEW_SYNTHETIC_FEEDBACK_LAB;else process.env.SEW_SYNTHETIC_FEEDBACK_LAB=previousFlag;
 }
});
