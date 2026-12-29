const assert = require("node:assert/strict");
const { test } = require("node:test");
const fs = require("node:fs");
const vm = require("node:vm");
const ts = require("typescript");

function load(path, dependencies, env = {}) {
  const module = { exports: {} };
  const js = ts.transpileModule(fs.readFileSync(path, "utf8"), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  vm.runInNewContext(js, { module, exports: module.exports, require: key => {
    assert.ok(Object.hasOwn(dependencies,key), key);
    return dependencies[key];
  }, Response, URL, console, process:{env} }, {filename:path});
  return module.exports;
}
const welcomePath="src/lib/studio-owner-welcome.ts";
const shop="shop-a", owner="owner-a", email="owner@example.test", studio="Atelier Sample";
function fixture({failure=false, enabled=true}={}) {
  let notice, emails = [], profiles = [], cleanups=0;
  const pool={query:async (sql,args)=>{
    if (/insert into private.studio_owner_welcomes/.test(sql)) {
      assert.match(sql,/on conflict \(shop_id, owner_id\) do nothing/);
      if(!notice) notice={shop:args[0],owner:args[1],title:args[2],body:args[3],state:"pending"};
    } else if (/set email_state = 'attempting'/.test(sql)) {
      assert.match(sql,/u.id = w.owner_id/); assert.match(sql,/m.shop_id = w.shop_id/);
      assert.match(sql,/lower\(u.email\) = \$3/);
      if (!notice || notice.shop!==args[0] || notice.owner!==args[1] || args[2]!==email || notice.state!=="pending") return {rows:[]};
      notice.state="attempting";
      return {rows:[{title:notice.title,body:notice.body,email}]};
    } else if (/set email_state = \$3/.test(sql)) {
      assert.equal(notice.shop,args[0]); assert.equal(notice.owner,args[1]);
      notice.state=args[2];
    } else if (/select title, body, created_at/.test(sql)) {
      assert.match(sql,/where shop_id = \$1 and owner_id = \$2/);
      return {rows:notice?.shop===args[0]&&notice?.owner===args[1]?[{title:notice.title,body:notice.body,created_at:"synthetic"}]:[]};
    } else if (/insert into public.shops/.test(sql)) {
      return {rows:[{id:shop,name:studio,slug:"atelier-sample", plan:"trial"}]};
    } else if (/insert into public.profiles/.test(sql)) profiles.push(args);
    return {rows:[]};
  }};
  const welcome=load(welcomePath,{"@/lib/db/pool":{getPool:()=>pool},"@/lib/mailer":{sendEmailDetailed:async mail=>{
    emails.push(mail);
    return {ok:!failure,provider:"apps-script"};
  }}}, {STUDIO_OWNER_WELCOME_EMAIL_ENABLED:String(enabled)});
  let tenant = {shopId:shop,userId:owner,role:"madam"};
  const notifications=load("src/app/api/studio-notifications/route.ts",{"@/lib/db/session":{getTenant:()=>tenant},"@/lib/db/pool":{getPool:()=>pool}});
  const client={auth:{admin:{createUser:async args=>{
    const user={id:owner};
    const provisioned=await args.provision(pool,user);
    return {data:{user,provisioned},error:null};
  }, deleteUser:async()=>{ cleanups++; }}},
  from:()=>({select:()=>({eq:()=>({single:async()=>({data:{id:owner,email,role:"madam"}})})}),delete:()=>({eq:async()=>{cleanups++;return {};}})})};
  const consentPolicy=load("src/lib/account-consent-policy.ts",{zod:require("zod")});
  const register=load("src/app/api/auth/register/route.ts",{
    "next/server":{NextResponse:Response},"@/lib/db/adminClient":{createAdminClient:()=>client},
    // These are ordinary password signups. An unexpected Google ticket
    // operation must fail the fixture, not silently create or link identity.
    "@/lib/alternative-auth/google-signup":Object.fromEntries(
      ["googleSignupProof","consumeGoogleSignup","clearGoogleSignup"].map(key=>[key,()=>{assert.fail("Unexpected Google signup operation: "+key);}])),
    "@/lib/public-links":load("src/lib/public-links.ts",{}),
    "@/lib/db/requestClient":{createRequestClient:()=>({auth:{signInWithPassword:async()=>({error:null})}})},
    "@/lib/identity":{findIdentityConflict:async()=>profiles.length?{message:"Duplicate"}:null},
    "@/lib/studio-registration":{validateStudioContact:()=>({contact:{contactEmail:"business@example.test",currency:"GHS"}})},
    "@/lib/account-consent-policy":consentPolicy,"@/lib/account-consent.server":{recordRegistrationConsent:async(_client,userId,shopId,consent)=>{assert.equal(userId,owner);assert.equal(shopId,shop);assert.equal(consent.adultConfirmed,false);assert.deepEqual({...consent.choices},{...consentPolicy.emptyAIChoices});}},
    "@/lib/studio-trial":{trialEndDate:()=>new Date()}, "@/lib/studio-owner-welcome":welcome,
    "@/lib/studio-registration-activation":{studioActivationEnabled:()=>false}
  });
  const signup=()=>register.POST(new Request("https://www.sewsiness.com/api/auth/register",{method:"POST",body:JSON.stringify({shopName:studio,fullName:"Example Owner",email,password:"example-test-password",contactEmail:"business@example.test",consent:{versions:consentPolicy.CONSENT_VERSIONS,termsAccepted:true,privacyAcknowledged:true,adultConfirmed:false,choices:consentPolicy.emptyAIChoices}})}));
  return {signup,emails,welcome, notifications, setTenant:v=>{tenant=v;}, notice:()=>notice,cleanups:()=>cleanups};
}
test("actual signup sends the matching welcome once to the registered mailbox; only the owner can see it in his studio",async()=>{
  const f=fixture();
  assert.equal((await f.signup()).status,200);
  assert.equal((await f.signup()).status,409);
  await Promise.all([f.welcome.deliverStudioOwnerWelcome(shop,owner,email), f.welcome.deliverStudioOwnerWelcome(shop,owner,email)]);
  assert.equal(f.emails.length,1);
  assert.equal(f.emails[0].to,email);
  assert.equal(f.emails[0].type,"studio_owner_welcome");
  assert.equal(f.notice().state,"accepted");
  const response=await f.notifications.GET();
  assert.match(response.headers.get("cache-control"),/no-store/);
  const items=(await response.json()).items;
  assert.equal(items.length,1);
  assert.equal(items[0].title,f.emails[0].subject);
  assert.equal(items[0].body,f.emails[0].body);
  for(const tenant of [{shopId:"wrong-shop",userId:owner,role:"madam"},{shopId:shop,userId:"other-owner",role:"madam"},{shopId:shop,userId:owner,role:"staff"}]){
    f.setTenant(tenant);
    assert.equal((await (await f.notifications.GET()).json()).items.length,0);
  }
  f.setTenant(null);
  assert.equal((await f.notifications.GET()).status,401);
});
test("unconfirmed provider does not undo registration or notification or allow a retry",async()=>{
  const f=fixture({failure:true});
  assert.equal((await f.signup()).status,200);
  assert.equal(f.cleanups(),0);
  assert.equal(f.notice().state,"unconfirmed");
  await f.welcome.deliverStudioOwnerWelcome(shop,owner,email);
  assert.equal(f.emails.length,1);
  assert.equal((await (await f.notifications.GET()).json()).items.length,1);
});
test("disabled mail still creates a durable notification",async()=>{
  const f=fixture({enabled:false});
  assert.equal((await f.signup()).status,200);
  assert.equal(f.emails.length,0);
  assert.equal((await (await f.notifications.GET()).json()).items.length,1);
});
test("maintained Apps Script only permits the exact welcome in transactional mode",()=>{
  const {studioWelcomeMessage}=fixture().welcome;
  const message=studioWelcomeMessage(studio);
  let mode, sent=0;
  const context=vm.createContext({
    ContentService:{createTextOutput: output=>({setMimeType:()=>JSON.parse(output)}),MimeType:{JSON:"json"}},
    PropertiesService:{getScriptProperties:()=>({getProperty:k=>({SEWSINESS_SECRET:"a".repeat(48),SEWSINESS_MODE:mode}[k])})},
    Session:{getEffectiveUser:()=>({getEmail:()=>"sewsinessapp@gmail.com"})},
    MailApp:{getRemainingDailyQuota:()=>10,sendEmail:()=>{sent++;}}
  });
  vm.runInContext(fs.readFileSync("integrations/google-apps-script/Code.gs","utf8"),context);
  const call=(overrides={})=>context.doPost({postData:{contents:JSON.stringify({secret:"a".repeat(48),channel:"email",type:"studio_owner_welcome",recipient:email,...message,...overrides})}});
  mode="pilot"; assert.equal(call().ok,false);
  mode="recovery"; assert.equal(call().ok,false);
  mode="live"; assert.equal(call().ok,false);
  mode="transactional"; assert.equal(call().ok,true);
  assert.equal(call({recipient:"extra@example.test,owner@example.test"}).ok,false);
  assert.equal(call({body:message.body.replace("www.sewsiness.com","example.test")}).ok,false);
  assert.equal(call({title:"Welcome to Sewsiness, Other Atelier!"}).ok,false);
  assert.equal(call({secret:"b".repeat(48)}).ok,false);
  assert.equal(sent,1);
});
