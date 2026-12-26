const test = require("node:test"), assert = require("node:assert/strict"), ts = require("typescript"), fs = require("node:fs");
function load(file, deps = {}) {
  const code=ts.transpileModule(fs.readFileSync(file,"utf8"),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
  const mod={exports:{}};
  new Function("require","module","exports",code)(name=>Object.hasOwn(deps,name)?deps[name]:require(name),mod,mod.exports);
  return mod.exports;
}
const menu=load("src/lib/menu-config.ts"), trial=load("src/lib/studio-trial.ts");
const plans=load("src/lib/plans.ts",{"@/lib/menu-config":menu,"@/lib/studio-trial":trial});
const now=new Date("2027-03-28T00:00:00.500Z");
test("precise exclusive trial expiry preserves every view and feature through final millisecond",()=>{
  const expiry=new Date(now);
  const before=plans.getPlanEntitlements("trial",expiry,new Date(now.getTime()-1));
  assert.equal(before.features.length,menu.MENU_DEFINITIONS.length);
  assert.equal(before.maxMembers,null);
  const after=plans.getPlanEntitlements("trial",expiry,now);
  assert.equal(after.readOnly,true);assert.equal(after.features.length,0);
  assert.equal(after.viewableFeatures.length,before.features.length);
});
test("Starter grants core writes and five seats; paid expiry leaves every record viewable",()=>{
  const expiry=new Date(now.getTime()+1);
  const starter=plans.getPlanEntitlements("starter",null,now,null,expiry);
  assert.equal(starter.maxMembers,5);
  for(const feature of ["orders","customers","payments","team","costing"])assert.equal(starter.canWrite(feature),true);
  for(const feature of ["style-assist","quote","portfolio","assets"])assert.equal(starter.canWrite(feature),false);
  for(const end of [null,"invalid",now])assert.equal(plans.getPlanEntitlements("starter",null,now,null,end).features.length,0);
  assert.equal(plans.requiredPlanForFeature("orders"),"starter");
  assert.equal(plans.requiredPlanForFeature("style-assist"),"pro");
  assert.equal(starter.viewableFeatures.length,menu.MENU_DEFINITIONS.length);
});
test("existing paid entitlements unchanged; new paid coverage expiry and Academy add-on do not grant write access",()=>{
  const pro=plans.getPlanEntitlements("pro",null,now);
  assert.equal(pro.maxMembers,10);assert.ok(pro.canWrite("style-assist"));
  const enterprise=plans.getPlanEntitlements("enterprise",null,now);
  assert.equal(enterprise.maxMembers,null);assert.equal(enterprise.features.length,menu.MENU_DEFINITIONS.length);
  const expired=plans.getPlanEntitlements("pro",null,now,new Date(now.getTime()+1000),now);
  assert.equal(expired.features.length,0);assert.equal(expired.viewableFeatures.length,enterprise.features.length);
});
test("actual proxy gates mutation paths and leaves owner renewal and reads accessible",async()=>{
  let shop={plan:"trial",trial_ends_at:"2000-01-01T00:00:00Z",subscription_ends_at:null,role:"madam",academy_enabled:true,academy_paid_until:null};
  let role={view:true,edit:true};
  const {proxy}=load("src/proxy.ts",{
    "@/lib/db/pool":{getPool:()=>({query:async(sql)=>({rows:sql.includes("private.sessions")?[shop]:[]})})},
    "@/lib/db/studio-session-idle":{studioSessionNotIdle:()=>"true"},
    "@/lib/menu-config":menu,"@/lib/plans":plans,
    "@/lib/role-access.server":{effectiveAccess:async()=>role},
    "@/lib/admin-access":{adminAreaForPath:()=>null,adminHasArea:()=>true},
  });
  const req=(pathname,method="POST")=>proxy({nextUrl:{pathname},method,cookies:{get:()=>({value:"test"})}});
  for(const path of ["/api/orders","/api/measurements","/api/financial-house/expenses","/api/design-plans","/api/style-assist","/api/quotes"]){
    assert.equal((await req(path)).status,403,path);
    assert.equal((await req(path,"GET")).status,200,path);
  }
  assert.equal((await req("/api/plan/upgrade-request")).status,200);
  assert.equal((await req("/api/plan/checkout")).status,403); // No new checkout access is enabled by this draft.
  shop={...shop,plan:"starter",subscription_ends_at:"2099-01-01T00:00:00Z"};
  assert.equal((await req("/api/orders")).status,200);
  assert.equal((await req("/api/financial-house/expenses")).status,200);
  assert.equal((await req("/api/design-plans","PUT")).status,200);
  assert.equal((await req("/api/style-assist")).status,403);
  assert.equal((await req("/api/quotes")).status,403);
  role={view:true,edit:false};
  assert.equal((await req("/api/orders")).status,403);
  assert.equal((await req("/api/orders","GET")).status,200);
});
