const {test}=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs"),vm=require("node:vm"),ts=require("typescript");
function load(path,deps={},env={}){const m={exports:{}};vm.runInNewContext(ts.transpileModule(fs.readFileSync(path,"utf8"),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText,{module:m,exports:m.exports,require:k=>{assert.ok(Object.hasOwn(deps,k),k);return deps[k]},Response,Request,TextDecoder,Uint8Array,process:{env},console});return m.exports;}
const revision="11111111-1111-4111-8111-111111111111",ctx={userId:"fixture-owner",shopId:"fixture-studio",role:"madam"};
const req=(revisionValue,automatic=false)=>new Request("https://sewsiness.com",{headers:{...(revisionValue?{"x-sewsiness-standing-revision":revisionValue}:{}),...(automatic?{"x-sewsiness-automatic-turn":"yes"}:{})}});
test("manual and standing consent fail closed for unknown adult status, stale revision, wrong purpose/provider, missing automatic permission",async()=>{
 let adult=false,current=revision,choices=new Set();
 const guard=load("src/lib/ai-dispatch-consent.server.ts",{"@/lib/account-consent.server":{accountConsentState:async()=>({adultEligible:adult}),hasCurrentStandingConsent:async(c,p,provider,r)=>adult&&r===current&&choices.has(p)&&provider===(p==="automaticTurns"?"local":"cloudflare")}});
 assert.equal(await guard.aiAdultEligible(ctx),false);
 assert.equal(await guard.validateAIDispatchConsent(ctx,req(), "cloudAudio","cloudflare"),false);
 adult=true;assert.equal(await guard.validateAIDispatchConsent(ctx,req(),"cloudAudio","cloudflare"),true);
 choices.add("cloudAudio");assert.equal(await guard.validateAIDispatchConsent(ctx,req(revision),"cloudAudio","cloudflare"),true);
 assert.equal(await guard.validateAIDispatchConsent(ctx,req(revision),"aiText","cloudflare"),false);
 assert.equal(await guard.validateAIDispatchConsent(ctx,req(revision),"cloudAudio","openai"),false);
 assert.equal(await guard.validateAIDispatchConsent(ctx,req(revision,true),"cloudAudio","cloudflare",true),false);
 choices.add("automaticTurns");assert.equal(await guard.validateAIDispatchConsent(ctx,req(revision,true),"cloudAudio","cloudflare",true),true);
 current="22222222-2222-4222-8222-222222222222";assert.equal(await guard.validateAIDispatchConsent(ctx,req(revision,true),"cloudAudio","cloudflare",true),false);
 adult=false;assert.equal(await guard.validateAIDispatchConsent(ctx,req(current,true),"cloudAudio","cloudflare",true),false);
});
test("actual external routes reject ineligible users before reservation/provider; standing guards are additional to explicit request consent",async()=>{
 let adult=false,standing=false,calls=0,reserves=0,revokeOnReserve=false;
 const guard=load("src/lib/ai-dispatch-consent.server.ts",{"@/lib/account-consent.server":{accountConsentState:async()=>({adultEligible:adult}),hasCurrentStandingConsent:async(c,p,v,r)=>adult&&standing&&r===revision}});
 class Err extends Error{constructor(status,message){super(message);this.status=status;}}
 const common={"@/lib/db/session":{getTenant:async()=>ctx},"@/lib/invitation-origin":{isInvitationOriginAllowed:()=>true},"@/lib/ai-dispatch-consent.server":guard};
 const speech=load("src/app/api/studio-assistant/speech/route.ts",{...common,"@/lib/style-assist-provider":{styleConfiguration:async()=>({}),StyleProviderError:Err},"@/lib/cloud-speech-policy":{MAX_WAV_BYTES:1000,validateCanonicalWav:()=>true},"@/lib/cloud-speech.server":{cloudSpeechReady:()=>true,speechAvailability:async()=>({enabled:true,available:true}),reserveCloudSpeech:async()=>{reserves++;if(revokeOnReserve)adult=false;return{}},releaseCloudSpeech:async()=>{},transcribeCloudSpeech:async()=>{calls++;return "fixture"}}},{STYLE_CLOUD_SPEECH_ENABLED:"true",STUDIO_HANDSFREE_ENABLED:"true"});
 const audio=(headers={})=>new Request("https://sewsiness.com",{method:"POST",headers:{"content-type":"audio/wav","x-sewsiness-audio-consent":"yes","x-sewsiness-hands-free":"yes",...headers},body:new Uint8Array(44)});
 const pro=load("src/app/api/studio-assistant/professional/route.ts",{...common,"@/lib/professional-assistant-policy":{validateProfessionalQuestion:s=>s},"@/lib/style-assist-provider":{StyleProviderError:Err},"@/lib/professional-assistant.server":{professionalConfig:async()=>({}),professionalAvailability:async()=>({enabled:true,available:true}),reserveProfessional:async()=>{reserves++;if(revokeOnReserve)adult=false;return{}},finishProfessional:async()=>{},askProfessional:async()=>{calls++;return {intent:"clarify",reply:"fixture"}}}});
 const text=(headers={},consent=true)=>new Request("https://sewsiness.com",{method:"POST",headers:{"content-type":"application/json","x-sewsiness-automatic-turn":"yes",...headers},body:JSON.stringify({text:"what fabric",consent})});
 assert.equal((await speech.POST(audio())).status,403);assert.equal((await pro.POST(text())).status,403);assert.equal(reserves,0);assert.equal(calls,0);
 adult=true;
 assert.equal((await speech.POST(audio({"x-sewsiness-standing-revision":revision}))).status,403);
 assert.equal((await pro.POST(text({"x-sewsiness-standing-revision":revision}))).status,403);
 standing=true;assert.equal((await speech.POST(audio({"x-sewsiness-audio-consent":"no","x-sewsiness-standing-revision":revision}))).status,403);assert.equal((await pro.POST(text({"x-sewsiness-standing-revision":revision},false))).status,400);assert.equal(reserves,0);assert.equal(calls,0);
 assert.equal((await speech.POST(audio({"x-sewsiness-standing-revision":revision}))).status,200);assert.equal((await pro.POST(text({"x-sewsiness-standing-revision":revision}))).status,200);assert.equal(reserves,2);assert.equal(calls,2);
 revokeOnReserve=true;assert.equal((await speech.POST(audio({"x-sewsiness-standing-revision":revision}))).status,403);adult=true;assert.equal((await pro.POST(text({"x-sewsiness-standing-revision":revision}))).status,403);assert.equal(reserves,4);assert.equal(calls,2);
});

const db=process.env.AI_DISPATCH_FIXTURE_DB;
test("isolated PostgreSQL actual saved consent and actual API handlers: adult, stale, cross-scope, revoked membership and mock-provider success",{skip:!db},async()=>{
 const u=new URL(db);assert.equal(u.hostname,"127.0.0.1");assert.equal(u.pathname,"/ai_dispatch_fixture");
 const {Pool}=require("pg"),crypto=require("node:crypto"),pool=new Pool({connectionString:db,max:4});
 const [user,other,shop,shop2]=Array.from({length:4},crypto.randomUUID);
 const owner={userId:user,shopId:shop,role:"madam"},staff={userId:other,shopId:shop,role:"staff"};
 let active=owner,provider=0,reserves=0,withdrawOnReserve=false;
 try{
  await pool.query("create schema private;create schema auth;create role anon;create role authenticated;create table auth.users(id uuid primary key,banned_until timestamptz);create table public.shops(id uuid primary key,suspended_at timestamptz);create table public.profiles(id uuid primary key,shop_id uuid,role text,is_active boolean);create table public.studio_memberships(user_id uuid,shop_id uuid,role text,status text,unique(user_id,shop_id));");
  await pool.query(fs.readFileSync("db/migrations/20270220_account_ai_consent.sql","utf8"));
  await pool.query("insert into auth.users(id) values($1),($2)",[user,other]);await pool.query("insert into shops(id) values($1),($2)",[shop,shop2]);await pool.query("insert into profiles values($1,$2,'madam',true),($3,$2,'staff',true)",[user,shop,other]);await pool.query("insert into studio_memberships values($1,$2,'madam','active'),($3,$2,'staff','active')",[user,shop,other]);
  const p=load("src/lib/account-consent-policy.ts",{zod:require("zod")});
  const service=load("src/lib/account-consent.server.ts",{"node:crypto":crypto,"@/lib/db/pool":{getPool:()=>pool},"@/lib/account-consent-policy":p});
  const guard=load("src/lib/ai-dispatch-consent.server.ts",{"@/lib/account-consent.server":service});
  class Err extends Error{constructor(status,message){super(message);this.status=status;}}
  const common={"@/lib/db/session":{getTenant:async()=>active},"@/lib/invitation-origin":{isInvitationOriginAllowed:()=>true},"@/lib/ai-dispatch-consent.server":guard};
  const reserve=async()=>{reserves++;if(withdrawOnReserve){const c=await service.readAccountConsent(owner);await service.withdrawAccountConsent(owner,c.revision);}return{};};
  const speech=load("src/app/api/studio-assistant/speech/route.ts",{...common,"@/lib/style-assist-provider":{styleConfiguration:async()=>({}),StyleProviderError:Err},"@/lib/cloud-speech-policy":{MAX_WAV_BYTES:1000,validateCanonicalWav:()=>true},"@/lib/cloud-speech.server":{cloudSpeechReady:()=>true,speechAvailability:async()=>({enabled:true,available:true}),reserveCloudSpeech:reserve,releaseCloudSpeech:async()=>{},transcribeCloudSpeech:async()=>{provider++;return "synthetic"}}},{STYLE_CLOUD_SPEECH_ENABLED:"true",STUDIO_HANDSFREE_ENABLED:"true"});
  const pro=load("src/app/api/studio-assistant/professional/route.ts",{...common,"@/lib/professional-assistant-policy":{validateProfessionalQuestion:s=>s},"@/lib/style-assist-provider":{StyleProviderError:Err},"@/lib/professional-assistant.server":{professionalConfig:async()=>({}),professionalAvailability:async()=>({enabled:true,available:true}),reserveProfessional:reserve,finishProfessional:async()=>{},askProfessional:async()=>{provider++;return {intent:"clarify",reply:"synthetic"}}}});
  const audio=r=>new Request("https://sewsiness.com",{method:"POST",headers:{"content-type":"audio/wav","x-sewsiness-audio-consent":"yes","x-sewsiness-hands-free":"yes",...(r?{"x-sewsiness-standing-revision":r}:{})},body:new Uint8Array(44)});
  const text=r=>new Request("https://sewsiness.com",{method:"POST",headers:{"content-type":"application/json","x-sewsiness-automatic-turn":"yes",...(r?{"x-sewsiness-standing-revision":r}:{})},body:JSON.stringify({text:"what fabric",consent:true})});
  const choices={...p.emptyAIChoices,cloudAudio:true,automaticTurns:true,aiText:true},adult={versions:p.CONSENT_VERSIONS,termsAccepted:true,privacyAcknowledged:true,adultConfirmed:true,choices};
  assert.equal((await speech.POST(audio())).status,403);assert.equal((await pro.POST(text())).status,403);assert.equal(reserves,0);
  const saved=await service.saveAccountConsent(owner,null,adult);assert.ok(saved);
  active=staff;assert.equal((await speech.POST(audio(saved.revision))).status,403);assert.equal((await pro.POST(text(saved.revision))).status,403);
  active=owner;assert.equal((await speech.POST(audio(saved.revision))).status,200);assert.equal((await pro.POST(text(saved.revision))).status,200);assert.equal(reserves,2);assert.equal(provider,2);
  const next=await service.saveAccountConsent(owner,saved.revision,adult);assert.ok(next);
  assert.equal((await speech.POST(audio(saved.revision))).status,403);assert.equal((await pro.POST(text(saved.revision))).status,403);
  withdrawOnReserve=true;assert.equal((await speech.POST(audio(next.revision))).status,403);assert.equal(provider,2);
  const withdrawn=await service.readAccountConsent(owner);assert.equal(withdrawn.adultConfirmed,false);
  assert.equal((await speech.POST(audio())).status,403);assert.equal((await pro.POST(text())).status,403);
  let current=await service.saveAccountConsent(owner,withdrawn.revision,adult);assert.ok(current);
  assert.equal((await pro.POST(text(current.revision))).status,403);assert.equal(provider,2);
  current=await service.saveAccountConsent(owner,(await service.readAccountConsent(owner)).revision,adult);assert.ok(current);
  await pool.query("update studio_memberships set status='removed' where user_id=$1 and shop_id=$2",[user,shop]);
  assert.equal((await speech.POST(audio(current.revision))).status,403);assert.equal((await pro.POST(text(current.revision))).status,403);assert.equal(reserves,4);assert.equal(provider,2);
 }finally{await pool.end();}
});
test("actual concept, sketch and stylist routes enforce purpose/provider and recheck after reservation; free guide works without adult",async()=>{
 let adult=false,choices=new Set(),config={provider:"cloudflare",imageProvider:"cloudflare"},reserved=0,provider=0,revoke=false;
 const guard=load("src/lib/ai-dispatch-consent.server.ts",{"@/lib/account-consent.server":{accountConsentState:async()=>({adultEligible:adult}),hasCurrentStandingConsent:async(c,p,v,r)=>adult&&r===revision&&v==="cloudflare"&&choices.has(p)}});
 const customer={id:"fixture-customer"},ctxWithCustomer={...ctx,db:{from:()=>({select(){return this},eq(){return this},maybeSingle:async()=>({data:customer,error:null})})}};
 const base={"@/lib/db/session":{getTenant:async()=>ctxWithCustomer},"@/lib/ai-dispatch-consent.server":guard,"@/lib/style-assist.server":{stylePlan:async()=>"trial",reserveStyleAttempt:async()=>{reserved++;if(revoke)adult=false},styleError:()=>Response.json({error:"fixture"},{status:500}),styleUsage:async()=>({textRemaining:4})},"@/lib/style-assist-provider":{styleConfiguration:async()=>config,generateStyleText:async()=>{provider++;return {concepts:[]}},generateStyleImage:async()=>{provider++;return "fake"}}};
 const parser={safeParse:d=>({success:true,data:d})};
 const generate=load("src/app/api/style-assist/generate/route.ts",{...base,"@/lib/style-assist-policy":{generationSchema:parser,localGuide:()=>({concepts:[]})}});
 const sketch=load("src/app/api/style-assist/visualize/route.ts",{...base,"@/lib/style-assist-policy":{imageSchema:parser}});
 const stylist=load("src/app/api/style-assist/conversation/route.ts",{...base,"@/lib/style-conversation-policy":{conversationSchema:parser},"@/lib/style-conversation-provider":{conversationReady:()=>true,replyToStylist:async()=>{provider++;return "fixture"}},"@/lib/invitation-origin":{isInvitationOriginAllowed:()=>true},"@/lib/assistant-preferences.server":{memoryAvailable:()=>false,readPreferences:async()=>null}},{STYLE_CONVERSATION_ENABLED:"true"});
 const req=(body,standing=true)=>new Request("https://sewsiness.com",{method:"POST",headers:{"content-type":"application/json",...(standing?{"x-sewsiness-standing-revision":revision}:{})},body:JSON.stringify(body)});
 const concept={customerId:customer.id,mode:"ai",consent:true,request:{garmentType:"dress"}},image={consent:true,concept:{garmentType:"dress"}},chat={customerId:customer.id,consent:true,turns:[{role:"user",text:"Suggest a neckline"}],garmentAudience:"womenswear"};
 assert.equal((await generate.POST(req({...concept,mode:"guide"},false))).status,200);
 for(const [route,body] of [[generate,concept],[sketch,image],[stylist,chat]])assert.equal((await route.POST(req(body))).status,403);
 assert.equal(provider,0);assert.equal(reserved,0);
 adult=true;choices.add("aiText");
 assert.equal((await generate.POST(req(concept))).status,200);assert.equal((await stylist.POST(req(chat))).status,200);assert.equal((await sketch.POST(req(image))).status,403);
 choices.add("aiDesign");assert.equal((await sketch.POST(req(image))).status,200);assert.equal(provider,3);assert.equal(reserved,3);
 config={provider:"openai",imageProvider:"openai"};
 for(const [route,body] of [[generate,concept],[sketch,image],[stylist,chat]])assert.equal((await route.POST(req(body))).status,403);
 assert.equal(provider,3);assert.equal(reserved,3);
 config={provider:"cloudflare",imageProvider:"cloudflare"};revoke=true;
 for(const [route,body] of [[generate,concept],[sketch,image],[stylist,chat]]){adult=true;assert.equal((await route.POST(req(body))).status,403);}
 assert.equal(provider,3);assert.equal(reserved,6);
});
