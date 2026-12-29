const {test}=require("node:test"), assert=require("node:assert/strict"), fs=require("node:fs"), vm=require("node:vm"), ts=require("typescript"), {randomUUID}=require("node:crypto");
function load(path, deps={}, env={},fetch=()=>{throw Error("Unexpected external request")},logger=console) {
  const module={exports:{}};
  const code=ts.transpileModule(fs.readFileSync(path,"utf8"),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
  vm.runInNewContext(code,{module,exports:module.exports,require:key=>{if(Object.hasOwn(deps,key))return deps[key];if(key==="node:crypto")return require("node:crypto");if(key==="@/lib/ai-dispatch-consent.server")return {aiAdultEligible:async()=>true,aiConsentMessage:"Review privacy choices.",validateAIDispatchConsent:async()=>true};assert.ok(Object.hasOwn(deps,key),key);return deps[key]},Response,Request,AbortSignal,FormData,TextEncoder,process:{env},console:logger,fetch},{filename:path});
  return module.exports;
}
const policy=load("src/lib/style-assist-policy.ts",{zod:require("zod")});
const speechPolicy=load("src/lib/cloud-speech-policy.ts");
const speechBudget=load("src/lib/cloud-speech-budget.server.ts",{"@/lib/cloud-speech-policy":speechPolicy});
const trialHelper=load("src/lib/studio-trial.ts");
const account="a".repeat(32);
const settings={style_ai_enabled:"true",style_text_provider:"cloudflare",style_image_provider:"cloudflare",
  style_cloudflare_account:account,style_cloudflare_token:"test-token-not-real",style_cloudflare_free_confirmed:"true",
  style_trial_text_limit:"12",style_trial_image_limit:"4",style_paid_text_limit:"0",style_paid_image_limit:"0",style_platform_image_limit:"600",style_platform_text_limit:"200",
  openai_api_key:"test-not-real",anthropic_api_key:"test-not-real",openai_style_model:"gpt-6-luna",openai_image_model:"gpt-image-2.6-flare",anthropic_model:"claude-haiku-5-5"};
function provider(cfg=settings,env={STYLE_CLOUDFLARE_FREE_APPROVED_ACCOUNT:account},fetch,logger){
  return load("src/lib/style-assist-provider.ts",{"@/lib/integration-settings":{getSettings:async()=>cfg},"@/lib/style-assist-policy":policy,"@/lib/cloud-speech-policy":speechPolicy},env,fetch,logger);
}
const brief=policy.requestSchema.parse({garmentType:"Wedding gown",fabricAvailable:"Lace",colourPreference:"Emerald"});
const sampleImage="iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=";

test("bounded garment fields, local guide, no false match or provenance, strip hidden data",()=>{
  assert.equal(policy.generationSchema.safeParse({customerId:randomUUID(),mode:"ai",request:{garmentType:"a".repeat(181)}}).success,false);
  assert.equal(policy.requestSchema.safeParse({garmentType:"Dress",designerDirection:"email me at fixture@example.test"}).success,false);
  const result=policy.localGuide(brief);
  assert.equal(result.concepts.length,3);
  assert.ok(result.concepts.every(c=>c.matchPercent===null&&c.conceptName.startsWith("Style guide")));
  assert.ok(policy.conceptsSchema.safeParse(result).success);
  const p=policy.generationSchema.parse({customerId:randomUUID(),mode:"ai",consent:true,request:{...brief,secret:"not-sent",customerName:"not-sent"}});
  assert.doesNotMatch(policy.makeStylePrompt(p.request),/not-sent/);
  const im=policy.imageSchema.parse({consent:true,concept:{silhouette:"A-line",conceptName:"Private name",customerId:"not-sent",secret:"not-sent"}});
  assert.doesNotMatch(policy.makeImagePrompt(im.concept),/Private name|not-sent/);
  assert.equal(policy.configuredCount("9999",4),0);assert.equal(policy.configuredCount("-1",4),0);
});
test("trial sketch allowance settings default to 12 and reject larger values",async()=>{
  const integration=load("src/lib/integration-settings.ts",{"node:crypto":require("node:crypto"),"@/lib/db/pool":{getPool:()=>({query:async()=>({rows:[]})})},"@/lib/style-assist-policy":policy});
  const setting=(await integration.describeSettings()).find(x=>x.key==="style_trial_image_limit");
  assert.equal(setting.effective,"12");assert.equal(setting.source,"default");
  assert.equal(policy.TRIAL_IMAGE_MONTHLY_MAX,12);
  for(const valid of ["0","4","12"])assert.equal(integration.validateSetting(setting,valid),null);
  for(const invalid of ["13","-1","1.5"])assert.notEqual(integration.validateSetting(setting,invalid),null);
});
test("default-off, account mismatch, unverified free and all paid providers fail closed",async()=>{
  for(const [cfg,env] of [
    [{...settings,style_ai_enabled:"false"},{STYLE_CLOUDFLARE_FREE_APPROVED_ACCOUNT:account}],
    [settings,{}],
    [{...settings,style_cloudflare_free_confirmed:"false"},{STYLE_CLOUDFLARE_FREE_APPROVED_ACCOUNT:account}],
    [{...settings,style_text_provider:"openai",style_image_provider:"openai"},{}],
    [{...settings,style_text_provider:"anthropic",style_image_provider:"openai"},{}],
  ]){
    const p=provider(cfg,env);const c=await p.styleConfiguration();
    assert.equal(c.textReady,false);assert.equal(c.imageReady,false);
    await assert.rejects(p.generateStyleText(c,brief),{status:503});
    await assert.rejects(p.generateStyleImage(c,{silhouette:"A-line"}),{status:503});
  }
});
test("live adapters mocked: direct approved free model only, fixed portrait, never expose identifiers, no retry/fallback",async()=>{
  const calls=[];let fail=false;
  const p=provider(settings,undefined,async(url,o)=>{
    calls.push({url,o});assert.equal(o.redirect,"error");
    if(fail)return Response.json({error:"secret upstream payload"},{status:429});
    if(url.endsWith(policy.providers.cloudflareImage)){
      assert.equal(o.body.get("width"),"1024");assert.equal(o.body.get("height"),"1536");assert.doesNotMatch(o.body.get("prompt"),/Private name|customerId/);
      return Response.json({success:true,result:{image:sampleImage}});
    }
    assert.ok(url.endsWith(policy.providers.cloudflareText));
    const body=JSON.parse(o.body);assert.equal(body.max_completion_tokens,2400);
    assert.doesNotMatch(JSON.stringify(body),/customerId|fixture@example.test/);
    return Response.json({success:true,result:{response:JSON.stringify(policy.localGuide(brief))}});
  });
  const c=await p.styleConfiguration();
  assert.equal(c.imageReady,true);assert.equal(c.textReady,true);
  assert.equal((await p.generateStyleText(c,brief)).concepts.length,3);
  const image=policy.imageSchema.parse({consent:true,concept:{silhouette:"A-line",conceptName:"Private name"}}).concept;
  assert.equal(await p.generateStyleImage(c,image),"data:image/png;base64,"+sampleImage);
  fail=true;
  await assert.rejects(p.generateStyleImage(c,image),e=>e.status===502&&!e.message.includes("secret"));
  assert.equal(calls.length,3);
});
test("actual route handlers guard tenant, customer, plan and consent before any provider call; local guide works offline",async()=>{
  const p=provider();let ctx=null,plan="trial",found=true,reserved=0,generated=0;
  const customerId=randomUUID(),shopId=randomUUID();
  const mockServer={stylePlan:async()=>{if(plan==="expired")throw new p.StyleProviderError(403,"View only");return plan;},
    styleError:e=>Response.json({error:e.message},{status:e.status??503}),
    reserveStyleAttempt:async()=>{reserved++}};
  const r=load("src/app/api/style-assist/generate/route.ts",{
    "@/lib/db/session":{getTenant:()=>ctx},"@/lib/style-assist-policy":policy,
    "@/lib/style-assist-provider":{styleConfiguration:async()=>({}),generateStyleText:async()=>{generated++;return policy.localGuide(brief)}},
    "@/lib/style-assist.server":mockServer
  });
  const send=(mode,consent)=>r.POST(new Request("https://example.invalid",{method:"POST",body:JSON.stringify({customerId,request:brief,mode,consent})}));
  assert.equal((await send("ai",true)).status,401);
  ctx={shopId,role:"madam",db:{from:t=>{assert.equal(t,"customers");return {select:col=>{assert.equal(col,"id");return {eq:(k,v)=>{assert.equal(k,"id");assert.equal(v,customerId);return{eq:(k,v)=>{assert.equal(k,"shop_id");assert.equal(v,shopId);return{maybeSingle:async()=>({data:found?{id:customerId}:null})}}}}}}}}}};
  plan="expired";assert.equal((await send("ai",true)).status,403);plan="trial";
  found=false;assert.equal((await send("ai",true)).status,404);found=true;
  assert.equal((await send("ai",undefined)).status,400);
  const guide=await send("guide",false);assert.equal(guide.status,200);assert.equal((await guide.json()).source,"guide");
  assert.equal(generated,0);assert.equal(reserved,0);
  assert.equal((await send("ai",true)).status,200);assert.equal(generated,1);assert.equal(reserved,1);
});
test("batch routes require both purposes and recheck exact receipt before dispatch; no standalone charge or repeat dispatch",async()=>{
  const id=randomUUID(),customerId=randomUUID(),shopId=randomUUID(),revision=randomUUID();
  const db={from:()=>({select:()=>({eq:()=>({eq:()=>({maybeSingle:async()=>({data:{id:customerId}})})})})})};
  let designAllowed=false, failRevision=false, reserved=0, textCalls=0, imageCalls=0, slotUsed=false, standalone=0;
  const rules=[];
  const p=provider();
  const server={
    stylePlan:async()=>"trial",styleError:e=>Response.json({error:e.message},{status:e.status??503}),
    reserveStyleAttempt:async()=>{standalone++},
    reserveVisualBatch:async()=>{reserved++;return {id,maxImages:3,consentRevision:revision}},
    completeVisualBatch:async()=>({id,imageIndices:[0,1,2]}),
    reserveVisualBatchImage:async()=>{if(slotUsed)throw new p.StyleProviderError(409,"Already requested");slotUsed=true;return revision},
    assertVisualBatchConsent:async(ctx,r)=>{assert.equal(r,revision);if(failRevision)throw new p.StyleProviderError(403,"Changed")}
  };
  const deps={"@/lib/db/session":{getTenant:async()=>({shopId,db})},"@/lib/style-assist-policy":policy,
    "@/lib/ai-dispatch-consent.server":{aiAdultEligible:async()=>true,aiConsentMessage:"Review privacy",validateAIDispatchConsent:async(ctx,req,purpose,provider,automatic,header)=>{rules.push({purpose,header});return purpose==="aiText"||designAllowed}},
    "@/lib/style-assist-provider":{styleConfiguration:async()=>({provider:"cloudflare",imageProvider:"cloudflare"}),generateStyleText:async()=>{textCalls++;return policy.localGuide(brief)},generateStyleImage:async()=>{imageCalls++;return "mock-image"}},
    "@/lib/style-assist.server":server};
  const generate=load("src/app/api/style-assist/generate/route.ts",deps);
  const visualize=load("src/app/api/style-assist/visualize/route.ts",deps);
  const request=body=>new Request("https://example.invalid",{method:"POST",body:JSON.stringify(body)});
  const body={customerId,request:brief,mode:"ai",consent:true,visualBatch:{id,maxImages:3,designConsent:true}};
  assert.equal((await generate.POST(request(body))).status,403);assert.equal(reserved,0);
  designAllowed=true;failRevision=true;
  assert.equal((await generate.POST(request(body))).status,403);assert.equal(textCalls,0);
  failRevision=false;
  const generated=await generate.POST(request(body));assert.equal(generated.status,200);assert.equal((await generated.json()).visualBatch.id,id);
  assert.ok(rules.some(x=>x.purpose==="aiDesign"&&x.header==="x-sewsiness-design-revision"));
  const sketch={consent:true,concept:{conceptName:"Fixture",silhouette:"A-line"},batch:{id,index:0}};
  assert.equal((await visualize.POST(request(sketch))).status,200);
  assert.equal((await visualize.POST(request(sketch))).status,409);
  assert.equal(textCalls,1);assert.equal(imageCalls,1);assert.equal(standalone,0);
});
const dbUrl=process.env.STYLE_ASSIST_TEST_DB;
test("UTC registration-anniversary windows clamp February and retain original date/time",()=>{
  const start=new Date("2027-01-31T15:32:41.123Z"),window=iso=>trialHelper.trialSketchWindow(start,new Date(iso));
  assert.equal(window("2027-01-31T15:32:41.122Z"),null);
  assert.equal(window("2027-01-31T15:32:41.123Z"),1);
  assert.equal(window("2027-02-28T15:32:41.122Z"),1);
  assert.equal(window("2027-02-28T15:32:41.123Z"),2);
  assert.equal(window("2027-03-31T15:32:41.122Z"),2);
  assert.equal(window("2027-03-31T15:32:41.123Z"),3);
  assert.equal(window("2027-04-30T15:32:41.122Z"),3);
  assert.equal(window("2027-04-30T15:32:41.123Z"),null);
  assert.equal(trialHelper.utcMonthAnniversary(new Date("2028-01-31T21:15:00Z"),1).toISOString(),"2028-02-29T21:15:00.000Z");
  assert.equal(trialHelper.utcMonthAnniversary(new Date("2028-01-31T21:15:00Z"),2).toISOString(),"2028-03-31T21:15:00.000Z");
  assert.equal(trialHelper.trialEndDate(start).toISOString(),"2027-04-30T15:32:41.123Z");
});
test("database: lower legacy limit and 12 per trial window, 36 max, no rollover/recredit; shared caps and paid allowance unchanged", {skip:!dbUrl},async()=>{
  // A disposable synthetic database only; never connect to DATABASE_URL or production.
  const address=new URL(dbUrl);assert.ok(["127.0.0.1","localhost"].includes(address.hostname));assert.equal(address.pathname,"/style_assist_fixture");
  const {Pool}=require("pg"),pool=new Pool({connectionString:dbUrl,max:15});
  const p=provider();const cfg=await p.styleConfiguration();
  let receiptRevision=randomUUID(),adultEligible=true;
  const server=load("src/lib/style-assist.server.ts",{"@/lib/account-consent.server":{accountConsentState:async()=>({adultEligible,record:{revision:receiptRevision}})},"@/lib/db/pool":{getPool:()=>pool},"@/lib/role-access.server":{loadRoleOverrides:async()=>new Map()},
    "@/lib/plans":{getPlanEntitlements:()=>({plan:"trial",canWrite:()=>true})},"@/lib/studio-trial":trialHelper,"@/lib/style-assist-policy":policy,"@/lib/style-assist-provider":p,"@/lib/cloud-speech-policy":speechPolicy,"@/lib/cloud-speech-budget.server":speechBudget});
  const [a,b,c,legacy,late,second,third,extended,shortened]=Array.from({length:9},randomUUID);
  try {
    await pool.query("create schema private; revoke all on schema private from public; create role anon; create role authenticated; create table public.shops(id uuid primary key,plan text default 'trial',created_at timestamptz default now()-interval '10 days',trial_ends_at timestamptz default now()+interval '3 months',suspended_at timestamptz)");
    await pool.query(fs.readFileSync("db/migrations/20270215_style_assist_usage.sql","utf8"));
    await pool.query("insert into public.shops(id) values($1),($2),($3),($4),($5)",[a,b,c,late,shortened]);
    await pool.query("insert into public.shops(id,created_at) values($1,now()-interval '1 month 2 days'),($2,now()-interval '1 month 2 days'),($3,now()-interval '2 months 2 days'),($4,now()-interval '3 months 2 days')",[legacy,second,third,extended]);
    await pool.query("update public.shops set trial_ends_at=now()-interval '1 day' where id=$1",[shortened]);
    await pool.query("insert into private.style_assist_trial_usage(shop_id,kind,used) values($1,'image',2),($1,'text',3),($2,'image',3)",[legacy,late]);
    await pool.query(fs.readFileSync("db/migrations/20270216_style_assist_trial_image_windows.sql","utf8"));
    await pool.query(fs.readFileSync("db/migrations/20270301_style_trial_reset_schema.sql","utf8"));
    assert.equal((await pool.query("select used from private.style_assist_trial_image_usage where shop_id=$1 and window_no=2",[legacy])).rows[0].used,2);
    assert.equal((await pool.query("select used from private.style_assist_trial_usage where shop_id=$1 and kind='image'",[legacy])).rows[0].used,2);
    // Simulate earlier anniversary windows and an old container's late debit.
    await pool.query("insert into private.style_assist_trial_usage(shop_id,kind,used) values($1,'image',1),($2,'image',8)",[second,third]);
    await pool.query("insert into private.style_assist_trial_image_usage(shop_id,window_no,used) values($1,1,1),($2,1,4),($2,2,4)",[second,third]);
    await pool.query("update private.style_assist_trial_usage set used=used+1 where shop_id=$1 and kind='image'",[late]);
    const tries=await Promise.allSettled(Array.from({length:10},()=>server.reserveStyleAttempt({shopId:a},"trial",cfg,"image")));
    assert.equal(tries.filter(r=>r.status==="fulfilled").length,4);
    assert.equal((await server.styleUsage({shopId:a},"trial",cfg)).imageRemaining,0);
    assert.equal((await server.styleUsage({shopId:b},"trial",cfg)).imageRemaining,4);
    await assert.rejects(server.reserveStyleAttempt({shopId:b},"pro",cfg,"image"),{status:429});
    // Global month cap counts across shops and doesn't refund on shop deletion.
    const tight={...cfg,cfg:{...cfg.cfg,style_platform_image_limit:"5"}};
    await server.reserveStyleAttempt({shopId:b},"trial",tight,"image");
    await assert.rejects(server.reserveStyleAttempt({shopId:c},"trial",tight,"image"),{status:429});
    assert.equal((await pool.query("select used from private.style_assist_platform_usage where kind='image'")).rows[0].used,5);
    await pool.query("delete from public.shops where id=$1",[b]);
    await assert.rejects(server.reserveStyleAttempt({shopId:c},"trial",tight,"image"),{status:429});
    // Migration debits were not refunded; current second window has 2 left.
    let usage=await server.styleUsage({shopId:legacy},"trial",cfg);
    assert.equal(usage.imageRemaining,2);assert.equal(usage.textRemaining,9);assert.equal(usage.trialImageWindow,2);
    await server.reserveStyleAttempt({shopId:legacy},"trial",cfg,"image");
    await server.reserveStyleAttempt({shopId:legacy},"trial",cfg,"image");
    await assert.rejects(server.reserveStyleAttempt({shopId:legacy},"trial",cfg,"image"),{status:429});
    // An older-container debit is persisted even when the window is exhausted.
    assert.equal((await server.styleUsage({shopId:late},"trial",cfg)).imageRemaining,0);
    await assert.rejects(server.reserveStyleAttempt({shopId:late},"trial",cfg,"image"),{status:429});
    assert.equal((await pool.query("select used from private.style_assist_trial_image_usage where shop_id=$1 and window_no=1",[late])).rows[0].used,4);
    // Prior unused slots do not roll over; prior full windows do not block this one.
    for(const [shop,window,totalUsed] of [[second,2,5],[third,3,12]]){
      usage=await server.styleUsage({shopId:shop},"trial",cfg);
      assert.equal(usage.imageRemaining,4);assert.equal(usage.trialImageWindow,window);
      const batch=await Promise.allSettled(Array.from({length:8},()=>server.reserveStyleAttempt({shopId:shop},"trial",cfg,"image")));
      assert.equal(batch.filter(r=>r.status==="fulfilled").length,4);
      assert.equal((await pool.query("select used from private.style_assist_trial_usage where shop_id=$1 and kind='image'",[shop])).rows[0].used,totalUsed);
      assert.equal((await server.styleUsage({shopId:shop},"trial",cfg)).imageRemaining,0);
    }
    for(const shop of [extended,shortened]){
      assert.equal((await server.styleUsage({shopId:shop},"trial",cfg)).imageRemaining,0);
      await assert.rejects(server.reserveStyleAttempt({shopId:shop},"trial",cfg,"image"),{status:429});
    }
    // The release upgrades only the old saved allowance, leaving every debit and unrelated setting intact.
    await pool.query("create role service_role; create table public.system_admins(id uuid primary key)");
    await pool.query(fs.readFileSync("db/migrations/037_integration_settings.sql","utf8"));
    await pool.query("insert into public.system_integration_settings(key,value,is_secret) values('style_trial_image_limit','4',false),('style_paid_image_limit','0',false),('style_platform_image_limit','600',false),('style_cloudflare_token','synthetic-ciphertext',true)");
    const migration=fs.readFileSync("db/migrations/20270228_trial_sketch_allowance.sql","utf8");
    await pool.query(migration);
    const actualSettings=(await pool.query("select key,value from public.system_integration_settings order by key")).rows;
    assert.deepEqual(actualSettings.map(r=>[r.key,r.value]),[["style_cloudflare_token","synthetic-ciphertext"],["style_paid_image_limit","0"],["style_platform_image_limit","600"],["style_trial_image_limit","12"]]);
    await pool.query("update public.system_integration_settings set value='0' where key='style_trial_image_limit'");await pool.query(migration);
    assert.equal((await pool.query("select value from public.system_integration_settings where key='style_trial_image_limit'")).rows[0].value,"0");
    const raised={...cfg,cfg:{...cfg.cfg,style_trial_image_limit:"12"}};
    assert.equal((await server.styleUsage({shopId:a},"trial",raised)).imageRemaining,8);
    assert.equal((await server.styleUsage({shopId:second},"trial",raised)).imageRemaining,8);
    assert.equal((await server.styleUsage({shopId:third},"trial",raised)).imageRemaining,8);
    const reserve=async(shop,n,config=raised)=>{const attempts=await Promise.allSettled(Array.from({length:n},()=>server.reserveStyleAttempt({shopId:shop},"trial",config,"image")));return attempts.filter(x=>x.status==="fulfilled").length;};
    assert.equal(await reserve(a,14),8);assert.equal((await server.styleUsage({shopId:a},"trial",raised)).imageRemaining,0);
    const dailyBefore=(await pool.query("select used from private.style_assist_platform_daily_usage where kind='image'")).rows[0].used;
    assert.equal(await reserve(second,12),Math.min(8,30-dailyBefore));
    assert.equal((await pool.query("select used from private.style_assist_platform_daily_usage where kind='image'")).rows[0].used,30);
    await assert.rejects(server.reserveStyleAttempt({shopId:third},"trial",raised,"image"),{status:429});
    // Move synthetic daily data to yesterday to simulate a new day, retaining all monthly/lifetime counters.
    await pool.query("update private.style_assist_platform_daily_usage set day=day-1 where kind='image'");
    assert.equal(await reserve(second,12),8-Math.min(8,30-dailyBefore));
    assert.equal(await reserve(third,12),8);
    const third36=randomUUID();
    await pool.query("insert into public.shops(id,created_at) values($1,now()-interval '2 months 2 days')",[third36]);
    await pool.query("insert into private.style_assist_trial_usage(shop_id,kind,used) values($1,'image',24)",[third36]);
    await pool.query("insert into private.style_assist_trial_image_usage(shop_id,window_no,used) values($1,1,12),($1,2,12)",[third36]);
    assert.equal((await server.styleUsage({shopId:third36},"trial",raised)).imageRemaining,12);
    assert.equal(await reserve(third36,16),12);
    assert.equal((await pool.query("select used from private.style_assist_trial_usage where shop_id=$1 and kind='image'",[third36])).rows[0].used,36);
    assert.equal((await server.styleUsage({shopId:third36},"trial",raised)).imageRemaining,0);
    await assert.rejects(server.reserveStyleAttempt({shopId:third36},"trial",raised,"image"),{status:429});
    assert.equal((await server.styleUsage({shopId:legacy},"trial",{...raised,cfg:{...raised.cfg,style_trial_image_limit:"13"}})).imageRemaining,0);
    await assert.rejects(server.reserveStyleAttempt({shopId:legacy},"pro",raised,"image"),{status:429});
    assert.equal((await server.styleUsage({shopId:extended},"trial",raised)).imageRemaining,0);
    // Visual batch migration preserves existing charged attempt/batch units,
    // and the standalone text allowance remains independent of batch text.
    await pool.query("create schema auth; create table auth.users(id uuid primary key)");
    await pool.query(fs.readFileSync("db/migrations/20270301_style_visual_batches.sql","utf8"));
    await pool.query("delete from private.style_assist_platform_usage; delete from private.style_assist_platform_daily_usage");
    const [batchStudio,otherStudio,legacyStudio,user,otherUser]=Array.from({length:5},randomUUID);
    await pool.query("insert into public.shops(id) values($1),($2),($3)",[batchStudio,otherStudio,legacyStudio]);
    await pool.query("insert into auth.users(id) values($1),($2)",[user,otherUser]);
    const context={shopId:batchStudio,userId:user,role:"madam"},foreign={shopId:otherStudio,userId:user,role:"madam"},other={...context,userId:otherUser};
    await pool.query("insert into private.style_assist_trial_usage(shop_id,kind,used) values($1,'text',12),($2,'image',2)",[batchStudio,legacyStudio]);
    await pool.query("insert into private.style_assist_trial_image_usage(shop_id,window_no,used) values($1,1,2)",[legacyStudio]);
    assert.equal((await server.styleUsage({shopId:legacyStudio},"trial",raised)).visualBatchRemaining,10);
    const initial=await server.styleUsage(context,"trial",raised);assert.equal(initial.visualBatchRemaining,12);assert.equal(initial.visualBatchImagesPerRequest,3);assert.equal(initial.textRemaining,0);
    const visualRequests=await Promise.allSettled(Array.from({length:16},()=>server.reserveVisualBatch(context,"trial",raised,{id:randomUUID(),maxImages:3})));
    const batches=visualRequests.filter(r=>r.status==="fulfilled").map(r=>r.value);assert.equal(batches.length,12);
    assert.equal((await server.styleUsage(context,"trial",raised)).visualBatchRemaining,0);
    await assert.rejects(server.reserveStyleAttempt(context,"trial",raised,"image"),{status:429});
    assert.equal((await pool.query("select used from private.style_assist_trial_usage where shop_id=$1 and kind='text'",[batchStudio])).rows[0].used,12);
    assert.equal((await pool.query("select used from private.style_assist_platform_usage where kind='text'")).rows[0].used,12);
    assert.equal((await pool.query("select used from private.style_assist_trial_image_usage where shop_id=$1 and window_no=1",[batchStudio])).rows[0].used,12);
    const generated=policy.localGuide(brief).concepts;
    const imageBrief=(index)=>policy.imageSchema.parse({consent:true,concept:{...generated[index],garmentType:brief.garmentType,garmentAudience:brief.garmentAudience}}).concept;
    const first=batches[0];
    await assert.rejects(server.reserveVisualBatchImage(context,"trial",raised,{id:first.id,index:0},imageBrief(0)),{status:403});
    const completed=await server.completeVisualBatch(context,first,generated,brief);assert.equal(completed.imageIndices.length,3);
    for(const wrong of [foreign,other])await assert.rejects(server.reserveVisualBatchImage(wrong,"trial",raised,{id:first.id,index:0},imageBrief(0)),{status:403});
    await assert.rejects(server.reserveVisualBatchImage(context,"trial",raised,{id:first.id,index:0},imageBrief(1)),{status:403});
    const replay=await Promise.allSettled(Array.from({length:8},()=>server.reserveVisualBatchImage(context,"trial",raised,{id:first.id,index:0},imageBrief(0))));
    assert.equal(replay.filter(r=>r.status==="fulfilled").length,1);
    assert.ok(replay.filter(r=>r.status==="rejected").every(r=>r.reason.status===409));
    await server.reserveVisualBatchImage(context,"trial",raised,{id:first.id,index:1},imageBrief(1));
    await server.reserveVisualBatchImage(context,"trial",raised,{id:first.id,index:2},imageBrief(2));
    await assert.rejects(server.reserveVisualBatchImage(context,"trial",raised,{id:first.id,index:3},imageBrief(2)),{status:403});
    for(const batch of batches.slice(1,10)){
      await server.completeVisualBatch(context,batch,generated,brief);
      for(let i=0;i<3;i++)await server.reserveVisualBatchImage(context,"trial",raised,{id:batch.id,index:i},imageBrief(i));
    }
    assert.equal((await pool.query("select used from private.style_assist_platform_daily_usage where kind='image'")).rows[0].used,30);
    await server.completeVisualBatch(context,batches[10],generated,brief);
    await assert.rejects(server.reserveVisualBatchImage(context,"trial",raised,{id:batches[10].id,index:0},imageBrief(0)),{status:429});
    // New synthetic day retains monthly attempt counts, permits remaining actual images.
    await pool.query("update private.style_assist_platform_daily_usage set day=day-1 where kind='image'");
    for(const batch of batches.slice(10)){
      await server.completeVisualBatch(context,batch,generated,brief);
      for(let i=0;i<3;i++)await server.reserveVisualBatchImage(context,"trial",raised,{id:batch.id,index:i},imageBrief(i));
    }
    assert.equal((await pool.query("select used from private.style_assist_platform_usage where kind='image'")).rows[0].used,36);
    assert.equal((await pool.query("select used from private.style_assist_trial_usage where shop_id=$1 and kind='image'",[batchStudio])).rows[0].used,12);
    // New batch IDs cannot be replayed even when an unsuccessful text attempt
    // never became ready. Standalone sketches also consume one batch.
    const abandoned=await server.reserveVisualBatch(foreign,"trial",raised,{id:randomUUID(),maxImages:3});
    await assert.rejects(server.reserveVisualBatch(foreign,"trial",raised,{id:abandoned.id,maxImages:3}),{status:409});
    assert.equal((await server.styleUsage(foreign,"trial",raised)).visualBatchRemaining,11);
    await server.reserveStyleAttempt(foreign,"trial",raised,"image");
    assert.equal((await server.styleUsage(foreign,"trial",raised)).visualBatchRemaining,10);
    await server.completeVisualBatch(foreign,abandoned,generated,brief);
    await pool.query("update private.style_assist_visual_batches set created_at=now()-interval '10 minutes',expires_at=now()-interval '4 minutes' where id=$1",[abandoned.id]);
    await assert.rejects(server.reserveVisualBatchImage(foreign,"trial",raised,{id:abandoned.id,index:0},imageBrief(0)),{status:403});
    const revokedBatch=await server.reserveVisualBatch(foreign,"trial",raised,{id:randomUUID(),maxImages:3});
    await server.completeVisualBatch(foreign,revokedBatch,generated,brief);
    receiptRevision=randomUUID();
    await assert.rejects(server.reserveVisualBatchImage(foreign,"trial",raised,{id:revokedBatch.id,index:0},imageBrief(0)),{status:403});
    adultEligible=false;
    await assert.rejects(server.reserveVisualBatch(foreign,"trial",raised,{id:randomUUID(),maxImages:3}),{status:403});
    adultEligible=true;
    const nextWindow=await server.reserveVisualBatch(foreign,"trial",raised,{id:randomUUID(),maxImages:3});
    await server.completeVisualBatch(foreign,nextWindow,generated,brief);
    await pool.query("update public.shops set created_at=now()-interval '1 month 3 days' where id=$1",[otherStudio]);
    await assert.rejects(server.reserveVisualBatchImage(foreign,"trial",raised,{id:nextWindow.id,index:0},imageBrief(0)),{status:403});
    assert.equal((await server.styleUsage(foreign,"trial",raised)).visualBatchRemaining,12);
    // Approved one-time reset captures the then-active trial window without
    // changing actual platform/day usage or historical lifetime counts.
    const [suspendedStudio,paidStudio,tailStudio,futureStudio]=Array.from({length:4},randomUUID);
    await pool.query("insert into public.shops(id,suspended_at) values($1,now())",[suspendedStudio]);
    await pool.query("insert into public.shops(id,plan) values($1,'pro')",[paidStudio]);
    await pool.query("insert into public.shops(id,created_at) values($1,now()-interval '1 month 2 days')",[tailStudio]);
    await pool.query("insert into private.style_assist_trial_usage(shop_id,kind,used) values($1,'image',5),($2,'image',7),($3,'image',8),($4,'image',9)",[suspendedStudio,tailStudio,extended,shortened]);
    await pool.query("insert into private.style_assist_trial_image_usage(shop_id,window_no,used) values($1,1,5),($2,2,3),($3,3,8),($4,1,9)",[suspendedStudio,tailStudio,extended,shortened]);
    await pool.query("insert into private.style_assist_paid_usage(shop_id,month,kind,used) values($1,date_trunc('month',now())::date,'image',2)",[paidStudio]);
    const legacyCtx={...context,shopId:legacyStudio};
    const oldIncomplete=await server.reserveVisualBatch(legacyCtx,"trial",raised,{id:randomUUID(),maxImages:3});
    const oldReady=await server.reserveVisualBatch(legacyCtx,"trial",raised,{id:randomUUID(),maxImages:3});
    assert.equal((await server.completeVisualBatch(legacyCtx,oldReady,generated,brief)).imageIndices.length,3);
    const actualRows=async()=>[(await pool.query("select * from private.style_assist_platform_usage order by month,kind")).rows,(await pool.query("select * from private.style_assist_platform_daily_usage order by day,kind")).rows,(await pool.query("select * from private.style_assist_trial_usage order by shop_id,kind")).rows,(await pool.query("select * from private.style_assist_paid_usage order by shop_id,month,kind")).rows];
    const beforeReset=await actualRows();
    const historyBefore=(await pool.query("select * from private.style_assist_visual_batches order by id")).rows;
    const resetSql=fs.readFileSync("db/migrations/20270302_style_trial_batch_reset.sql","utf8");
    await pool.query(resetSql);
    assert.deepEqual(await actualRows(),beforeReset);
    assert.deepEqual((await pool.query("select * from private.style_assist_visual_batches order by id")).rows,historyBefore);
    const snapshot=(await pool.query("select * from private.style_assist_trial_batch_reset_baseline order by shop_id")).rows;
    for(const shopId of [batchStudio,legacyStudio,a,tailStudio]){
      assert.equal((await server.styleUsage({shopId},"trial",raised)).visualBatchRemaining,12);
      assert.ok(snapshot.some(r=>r.shop_id===shopId));
    }
    const tail=snapshot.find(r=>r.shop_id===tailStudio);
    assert.deepEqual([tail.window_no,tail.used_before,tail.lifetime_before,tail.previous_unassigned],[2,7,7,4]);
    assert.equal((await pool.query("select used from private.style_assist_trial_image_usage where shop_id=$1 and window_no=2",[tailStudio])).rows[0].used,7);
    for(const shopId of [suspendedStudio,extended,shortened]){
      assert.equal((await server.styleUsage({shopId},"trial",raised)).visualBatchRemaining,0);
      assert.ok(!snapshot.some(r=>r.shop_id===shopId));
    }
    assert.ok(!snapshot.some(r=>r.shop_id===paidStudio));
    await assert.rejects(server.reserveVisualBatchImage(legacyCtx,"trial",raised,{id:oldReady.id,index:0},imageBrief(0)),{status:403});
    assert.equal((await server.completeVisualBatch(legacyCtx,oldIncomplete,generated,brief)).imageIndices.length,0);
    await pool.query("insert into public.shops(id) values($1)",[futureStudio]);
    assert.equal((await server.styleUsage({shopId:futureStudio},"trial",raised)).visualBatchRemaining,12);
    assert.equal((await pool.query("select count(*)::int n from private.style_assist_trial_batch_reset_baseline where shop_id=$1",[futureStudio])).rows[0].n,0);
    // Configured actual shared limits remain hard after the studio reset.
    const usedImages=(await pool.query("select sum(used)::int n from private.style_assist_platform_usage where kind='image'")).rows[0].n;
    const exhausted={...raised,cfg:{...raised.cfg,style_platform_image_limit:String(usedImages)}};
    await assert.rejects(server.reserveVisualBatch(context,"trial",exhausted,{id:randomUUID(),maxImages:3}),{status:429});
    assert.equal((await server.styleUsage(context,"trial",raised)).visualBatchRemaining,12);
    // Race retries against fresh requests; exactly one ledger baseline survives.
    await Promise.all([pool.query(resetSql),server.reserveVisualBatch(context,"trial",raised,{id:randomUUID(),maxImages:3}),pool.query(resetSql)]);
    const hardCap=await Promise.allSettled(Array.from({length:16},()=>server.reserveVisualBatch(context,"trial",raised,{id:randomUUID(),maxImages:3})));
    assert.equal(hardCap.filter(r=>r.status==="fulfilled").length,11);
    assert.equal((await server.styleUsage(context,"trial",raised)).visualBatchRemaining,0);
    assert.deepEqual((await pool.query("select * from private.style_assist_trial_batch_reset_baseline order by shop_id")).rows,snapshot);
    assert.equal((await pool.query("select count(*)::int n from private.style_assist_trial_batch_reset_epoch")).rows[0].n,1);
    assert.equal((await pool.query("select used from private.style_assist_trial_usage where shop_id=$1 and kind='image'",[batchStudio])).rows[0].used,24);
    // An untouched historical current window cannot carry its reset credit
    // forward: a subsequent legitimate window starts with twelve, not more.
    await pool.query("update public.shops set created_at=now()-interval '2 months 3 days' where id=$1",[tailStudio]);
    assert.equal((await server.styleUsage({shopId:tailStudio},"trial",raised)).visualBatchRemaining,12);
        const client=await pool.connect();try{await client.query("set role authenticated");await assert.rejects(client.query("select * from private.style_assist_trial_usage"),{code:"42501"});await assert.rejects(client.query("select * from private.style_assist_trial_image_usage"),{code:"42501"});await assert.rejects(client.query("select * from private.style_assist_visual_batches"),{code:"42501"});await assert.rejects(client.query("select * from private.style_assist_trial_batch_reset_epoch"),{code:"42501"});await assert.rejects(client.query("select * from private.style_assist_trial_batch_reset_baseline"),{code:"42501"});}
    finally {await client.query("reset role");client.release();}
  }finally{await pool.end();}
});
test("actual image endpoint refuses omitted consent or invalid bounds, reserves before one generation",async()=>{
  const p=provider();let ctx=null,reserves=0,generated=0;
  const r=load("src/app/api/style-assist/visualize/route.ts",{
    "@/lib/db/session":{getTenant:()=>ctx},"@/lib/style-assist-policy":policy,
    "@/lib/style-assist-provider":{styleConfiguration:async()=>({}),generateStyleImage:async(c,b)=>{assert.equal(reserves,1);assert.equal(b.silhouette,"A-line");assert.ok(!("customerId" in b));generated++;return "data:image/png;base64,"+sampleImage}},
    "@/lib/style-assist.server":{stylePlan:async()=>"trial",styleError:e=>Response.json({error:e.message},{status:e.status??503}),reserveStyleAttempt:async()=>{reserves++}}
  });
  const send=(consent,concept)=>r.POST(new Request("https://example.invalid",{method:"POST",body:JSON.stringify({consent,concept})}));
  assert.equal((await send(true,{silhouette:"A-line"})).status,401);ctx={shopId:randomUUID(),role:"madam"};
  assert.equal((await send(false,{silhouette:"A-line"})).status,400);
  assert.equal((await send(true,{silhouette:"a".repeat(701)})).status,400);
  const ok=await send(true,{silhouette:"A-line",customerId:"private"});assert.equal(ok.status,200);
  assert.match((await ok.json()).imageUrl,/^data:image\/png;base64,/);assert.equal(generated,1);assert.equal(reserves,1);
});

test("Cloudflare written concepts through actual handler: compact JSON, reasoning disabled, structured variants and bounded failure",async()=>{
  const customerId=randomUUID(),shopId=randomUUID(),calls=[],logged=[];
  let reservations=0,result;
  const compact={concepts:policy.localGuide(brief).concepts.map((c,i)=>{
    const {matchPercent,...rest}=c;
    return {...rest,conceptName:"Fixture garment "+(i+1),designDirection:"Sew a mock sample after checking fit."};
  })};
  const json=JSON.stringify(compact),fenced="\x60\x60\x60json\n"+json+"\n\x60\x60\x60";
  const p=provider(settings,undefined,async(url,o)=>{
    calls.push({url,o});
    assert.equal(url,"https://api.cloudflare.com/client/v4/accounts/"+account+"/ai/run/"+policy.providers.cloudflareText);
    const body=JSON.parse(o.body);
    assert.equal(body.max_completion_tokens,2400);assert.equal(body.chat_template_kwargs.enable_thinking,false);
    assert.equal(body.response_format.type,"json_object");assert.equal(body.stream,false);
    assert.equal(body.store,false);assert.equal(body.n,1);
    assert.equal(body.messages[0].role,"system");assert.equal(body.messages[1].role,"user");
    assert.doesNotMatch(JSON.stringify(body),new RegExp(customerId+"|"+shopId+"|NEVER-SEND|fixture@example.test"));
    return Response.json({success:true,result});
  },{warn:(...args)=>logged.push(args)});
  const ctx={shopId,role:"madam",db:{from:()=>({select:()=>({eq:()=>({eq:()=>({maybeSingle:async()=>({data:{id:customerId}})})})})})}};
  const route=load("src/app/api/style-assist/generate/route.ts",{
    "@/lib/db/session":{getTenant:()=>ctx},"@/lib/style-assist-policy":policy,
    "@/lib/style-assist-provider":p,"@/lib/style-assist.server":{
      stylePlan:async()=>"trial",reserveStyleAttempt:async()=>{reservations++},
      styleError:e=>Response.json({error:e.message},{status:e.status??503}),
    }
  });
  const send=()=>route.POST(new Request("https://example.invalid",{method:"POST",body:JSON.stringify({customerId,mode:"ai",consent:true,request:{...brief,customerName:"NEVER-SEND",email:"fixture@example.test"}})}));
  const valid=[
    {response:compact}, {response:json}, {response:fenced},
    {choices:[{finish_reason:"stop",message:{content:json,reasoning_content:"NEVER-SEND"}}]},
    {response:"",choices:[{finish_reason:"stop",message:{content:json}}]},
    {choices:[{finish_reason:"stop",message:{content:null,parsed:compact,reasoning_content:"NEVER-SEND"}}]},
    {choices:[{finish_reason:"stop",message:{content:[{type:"text",text:json.slice(0,10)},{type:"text",text:json.slice(10)}]}}]},
    compact,
  ];
  for(result of valid){
    const prior=calls.length;
    const resp=await send();assert.equal(resp.status,200);
    const data=await resp.json();assert.equal(data.source,"ai");assert.equal(data.dataConfidence,"Limited");
    assert.equal(data.concepts.length,3);assert.ok(data.concepts.every(c=>c.matchPercent===null));
    assert.equal(calls.length,prior+1);
  }
  const invalid=[
    [{choices:[{message:{reasoning_content:"NEVER-SEND"}}]},"missing-content"],
    [{response:"NEVER-SEND"},"invalid-json"],
    [{response:{concepts:compact.concepts.slice(0,2)}},"invalid-shape"],
    [{response:{concepts:compact.concepts.map(c=>({...c,neckline:null}))}},"invalid-shape"],
    [{choices:[{finish_reason:"length",message:{content:json}}]},"response-limit"],
    [{choices:[{message:{content:[{type:"reasoning",text:json}]}}]},"invalid-shape"],
  ];
  for(const [value,reason] of invalid){
    result=value;const prior=calls.length;
    const response=await send();assert.equal(response.status,502);assert.equal(calls.length,prior+1);
    assert.doesNotMatch(await response.text(),/NEVER-SEND|fixture@example.test/);
    assert.equal(logged.at(-1)[1],reason);
  }
  assert.equal(reservations,valid.length+invalid.length);
  assert.doesNotMatch(JSON.stringify(logged),/NEVER-SEND|fixture@example.test|test-token|Fixture garment/);
});

test("explicit garment audience is optional, non-identifying, and reaches both text and sketch adapters",async()=>{
  const requests=[];
  const adapter=provider(settings,undefined,async(url,o)=>{
    if(url.endsWith(policy.providers.cloudflareImage)){
      const prompt=o.body.get("prompt");requests.push(prompt);
      return Response.json({success:true,result:{image:sampleImage}});
    }
    const body=JSON.parse(o.body);requests.push(body.messages[1].content);
    return Response.json({success:true,result:{response:JSON.stringify(policy.localGuide(brief))}});
  });
  const config=await adapter.styleConfiguration();
  for(const [garmentAudience,garmentType] of [["menswear","Kaftan"],["womenswear","Kaba and slit"],["unisex","Tailored jacket"]]){
    const req=policy.requestSchema.parse({garmentAudience,garmentType,customerGender:"never-send",customerName:"never-send"});
    assert.equal(req.garmentAudience,garmentAudience);
    assert.doesNotMatch(policy.makeStylePrompt(req),/never-send/);
    assert.equal(policy.localGuide(req).concepts.length,3);
    await adapter.generateStyleText(config,req);
    const image=policy.imageSchema.parse({consent:true,concept:{garmentAudience,garmentType,conceptName:"never-send",customerGender:"never-send"}}).concept;
    await adapter.generateStyleImage(config,image);
    for(const sent of requests.slice(-2)){
      assert.ok(sent.includes(garmentAudience));assert.ok(sent.includes(garmentType));assert.doesNotMatch(sent,/never-send/);
    }
  }
  assert.equal(policy.requestSchema.parse({garmentType:"Agbada"}).garmentAudience,undefined);
  assert.equal(policy.requestSchema.safeParse({garmentType:"Agbada",garmentAudience:"invalid"}).success,false);
  assert.equal(policy.imageSchema.safeParse({consent:true,concept:{garmentType:"Dress",garmentAudience:"invalid"}}).success,false);
});
