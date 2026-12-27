const {test}=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs"),vm=require("node:vm"),ts=require("typescript");
const load=(path,deps={},extra={})=>{const m={exports:{}};vm.runInNewContext(ts.transpileModule(fs.readFileSync(path,"utf8"),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText,{module:m,exports:m.exports,require:k=>{assert.ok(Object.hasOwn(deps,k),k);return deps[k]},Response,Request,URL,...extra},{filename:path});return m.exports;};
const policy=load("src/lib/pilot-feedback.ts",{zod:require("zod")}),gate=load("src/lib/pilot-feedback-gate.ts");
const valid={screen:"assistant",command:"voice_turn",outcome:"retry"};
const repeat=(event,n)=>Array.from({length:n},()=>event);
test("strict categorical allowlist rejects raw content, customer/identity/IP, unknown categories, invalid screen-command",()=>{
 assert.ok(policy.parseSyntheticEvent(valid));
 for(const e of [{...valid,userId:"x"},{...valid,shopId:"x"},{...valid,customer:"Example"},{...valid,query:"raw"},{...valid,audio:"raw"},{...valid,ip:"127.0.0.1"},{...valid,when:"now"},{...valid,command:"my prompt"},{...valid,screen:"finance"},{...valid,outcome:"unknown"}]){
  assert.equal(policy.parseSyntheticEvent(e),null);assert.throws(()=>policy.summarizeSyntheticEvents([e]),/Invalid synthetic/);
 }
 assert.throws(()=>policy.summarizeSyntheticEvents(repeat(valid,5001)),/too large/);
});
test("below-threshold cells suppressed; no totals, drilldown, exact counts or completion denominator",()=>{
 assert.equal(policy.summarizeSyntheticEvents(repeat(valid,9)).rows.length,0);
 const rows=policy.summarizeSyntheticEvents([...repeat(valid,10),...repeat({...valid,outcome:"blocked"},9),...repeat({...valid,outcome:"completed"},100)]).rows;
 assert.equal(rows.length,1);assert.equal(rows[0].volume,"10–19");assert.equal(rows[0].outcome,"Retry needed");assert.equal(rows[0].reviewStatus,"needs_review");
 assert.deepEqual(Object.keys(rows[0]).sort(),["screen","command","outcome","volume","suggestion","reviewStatus"].sort());
 const a=JSON.stringify(policy.summarizeSyntheticEvents(repeat(valid,10))),b=JSON.stringify(policy.summarizeSyntheticEvents(repeat(valid,19)));assert.equal(a,b);
});
test("fixture deterministic, bounded top five, review only, threshold not users",()=>{
 const a=policy.summarizeSyntheticEvents(policy.sampleSyntheticEvents());assert.equal(a.mode,"synthetic_only");assert.equal(a.rows.length,5);assert.equal(a.rows[0].volume,"20–39");assert.equal(a.rows[0].command,"Voice conversation");assert.ok(a.rows.every(x=>x.reviewStatus==="needs_review"));
});
test("production and default-off gate; super-admin, cross-site, no filters or write handlers",async()=>{
 let env={NODE_ENV:"production",SEW_SYNTHETIC_FEEDBACK_LAB:"1"},session=null,calls=0;
 const route=load("src/app/api/admin/pilot-feedback/route.ts",{"@/lib/pilot-feedback":policy,"@/lib/pilot-feedback-gate":gate,"@/lib/db/session":{getSystemAdminSession:async()=>{calls++;return session}}},{process:{get env(){return env;}}});
 const req=(query="",headers={})=>new Request("https://sewsiness.invalid/api/admin/pilot-feedback"+query,{headers});
 assert.equal((await route.GET(req())).status,404);assert.equal(calls,0);
 env={NODE_ENV:"development"};assert.equal((await route.GET(req())).status,404);
 env.SEW_SYNTHETIC_FEEDBACK_LAB="1";assert.equal((await route.GET(req("",{"sec-fetch-site":"cross-site"}))).status,403);
 assert.equal((await route.GET(req("?studio=example"))).status,400);assert.equal((await route.GET(req())).status,401);
 session={isSuper:false};assert.equal((await route.GET(req())).status,403);
 session={isSuper:true};const r=await route.GET(req());assert.equal(r.status,200);assert.match(r.headers.get("cache-control"),/no-store/);assert.equal((await r.json()).mode,"synthetic_only");
 for(const method of ["POST","PUT","PATCH","DELETE"])assert.equal(route[method],undefined);
});
