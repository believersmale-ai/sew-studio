// Actual identity resolver with synthetic server session and database doubles.
// SQL constraints and persistence are also exercised in the PostgreSQL job.
const test=require("node:test");
const assert=require("node:assert/strict");
const ts=require("typescript");
const fs=require("node:fs");
const path=require("node:path");
const root=path.resolve(__dirname,"../src");
function fixture(){
  const state={tenant:null,allowed:true,publicCookie:true,studioRows:new Map(),requests:[],emails:0};
  const pub={id:"public-learner",email:"same@example.test",full_name:"Public learner"};
  const query=async(sql,args=[])=>{
    state.requests.push({sql,args});
    if(/from public\.academy_learner_sessions/.test(sql)){
      assert.match(sql,/l\.auth_kind = 'email'/);
      return {rows:state.publicCookie?[pub]:[]};
    }
    if(/where studio_user_id=\$1/.test(sql))return {rows:state.studioRows.has(args[0])?[state.studioRows.get(args[0])]:[]};
    if(/insert into public\.academy_learners \(studio_user_id/.test(sql)){
      assert.match(sql,/on conflict \(studio_user_id\)/);
      assert.doesNotMatch(sql,/lower\(email\)/);
      const prior=state.studioRows.get(args[0]);
      const row={id:prior?.id||"studio-"+args[0],email:state.tenant.email,full_name:prior?.full_name||"Studio learner"};
      state.studioRows.set(args[0],row);
      return{rows:[row]};
    }
    if(/insert into public\.academy_learner_sessions/.test(sql)){
      assert.match(sql,/l\.auth_kind = 'email'/);
      return {rowCount:args[1]===pub.id?1:0};
    }
    if(/update public\.academy_learners set last_seen_at/.test(sql))return {rows:[]};
    if(/select c\.id, c\.learner_id/.test(sql)||/update public\.academy_auth_codes c/.test(sql)){
      assert.match(sql,/l\.auth_kind = 'email'/);return{rows:[]};
    }
    throw Error("Unexpected query: "+sql);
  };
  const mod={exports:{}};
  const {outputText}=ts.transpileModule(fs.readFileSync(path.join(root,"lib/academy/auth.ts"),"utf8"),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS,esModuleInterop:true}});
  const inject=name=>{
    if(name==="next/headers")return{cookies:async()=>({get:()=>state.publicCookie?{value:"valid-public-cookie-fixture-12345"}:undefined,set:()=>{},delete:()=>{state.publicCookie=false}})};
    if(name==="@/lib/db/pool")return{getPool:()=>({query})};
    if(name==="@/lib/db/session")return{getTenant:async()=>state.tenant};
    if(name==="./studio-catalogue-access")return{studioCourseCatalogueAvailable:async()=>state.allowed};
    if(name==="@/lib/mailer")return{sendEmail:async()=>{state.emails++}};
    if(name==="@/lib/website-content.server")return{getAppBaseUrl:async()=>"https://fixture.test"};
    return require(name);
  };
  new Function("require","module","exports",outputText)(inject,mod,mod.exports);
  return{state,auth:mod.exports,pub};
}
test("studio session bypasses OTP even when the legacy public cookie has the same email",async()=>{
  const {state,auth,pub}=fixture();
  assert.equal((await auth.getLearner()).id,pub.id);
  state.tenant={userId:"one",shopId:"shop",email:pub.email,role:"madam"};
  let learner=await auth.getLearner();
  assert.equal(learner.id,"studio-one");
  assert.equal(learner.authKind,"studio");
  state.publicCookie=false;
  assert.equal((await auth.getLearner()).id,learner.id);
  assert.equal(state.emails,0);
  state.tenant={...state.tenant,userId:"two"};
  assert.equal((await auth.getLearner()).id,"studio-two");
  state.tenant={...state.tenant,userId:"one",email:"changed@example.test"};
  learner=await auth.getLearner();
  assert.equal(learner.email,"changed@example.test");assert.equal(learner.id,"studio-one");
  assert.equal(state.studioRows.size,2);
});
test("revocation and catalogue restrictions cannot be bypassed with a different public cookie",async()=>{
  const {state,auth}=fixture();
  state.tenant={userId:"one",shopId:"shop",email:"same@example.test",role:"staff"};
  state.allowed=false;
  assert.equal(await auth.getLearner(),null);assert.equal(state.studioRows.size,0);
  state.allowed=true;
  assert.equal((await auth.getLearner()).authKind,"studio");
  state.tenant=null;state.publicCookie=false;
  assert.equal(await auth.getLearner(),null);
});
test("email sign-in APIs cannot create a public session for a studio identity",async()=>{
  const {state,auth}=fixture();
  state.tenant={userId:"one",shopId:"shop",email:"same@example.test",role:"madam"};
  const learner=await auth.getLearner();
  await assert.rejects(auth.startSession(learner.id),/unavailable/);
  assert.equal(await auth.verifyCode("same@example.test","123456"),null);
  assert.equal(await auth.verifyLinkToken("fictional-token-12345678901234567890"),null);
});
