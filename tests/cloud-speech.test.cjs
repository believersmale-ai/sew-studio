const {test}=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs"),vm=require("node:vm"),ts=require("typescript"),crypto=require("node:crypto");
function load(path,deps={},env={},fetch=()=>{throw Error("No external requests")}){const box={exports:{}};vm.runInNewContext(ts.transpileModule(fs.readFileSync(path,"utf8"),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText,{module:box,exports:box.exports,require:k=>{if(k==="@/lib/ai-dispatch-consent.server")return {aiAdultEligible:async()=>true,aiConsentMessage:"Review privacy choices.",validateAIDispatchConsent:async()=>true};assert.ok(Object.hasOwn(deps,k),k);return deps[k]},Response,Request,AbortController,AbortSignal,URL,URLSearchParams,TextEncoder,TextDecoder,Buffer,Uint8Array,Float32Array,DataView,process:{env},console,fetch});return box.exports;}
const policy=load("src/lib/cloud-speech-policy.ts"),budget=load("src/lib/cloud-speech-budget.server.ts",{"@/lib/cloud-speech-policy":policy});
const account="a".repeat(32),env={STYLE_CLOUD_SPEECH_ENABLED:"true",STYLE_CLOUDFLARE_FREE_APPROVED_ACCOUNT:account,STYLE_CLOUD_SPEECH_FREE_APPROVED_ACCOUNT:account},cfg={provider:"cloudflare",imageProvider:"cloudflare",textReady:true,imageReady:true,textModel:"@cf/google/gemma-4-26b-a4b-it",cfg:{style_cloudflare_account:account,style_cloudflare_token:"not-a-real-secret",style_cloudflare_free_confirmed:"true"}};
class StyleProviderError extends Error{constructor(status,message){super(message);this.status=status;}}
const wav=()=>policy.encodeCanonicalPcm(new Float32Array(48000).fill(0.001),48000);
test("strict canonical WAV and duration, hostile headers and no hidden chunks",()=>{
 const b=wav();assert.equal(b.length,32044);assert.equal(policy.validateCanonicalWav(b),true);
 for(const [at,value] of [[0,0],[4,0],[12,0],[16,17],[20,3],[22,2],[24,0],[28,0],[32,4],[34,8],[36,0],[40,0]]){
  const bad=b.slice();bad[at]=value===0?255:value;assert.equal(policy.validateCanonicalWav(bad),false,"offset "+at);
 }
 assert.equal(policy.validateCanonicalWav(b.subarray(0,b.length-2)),false);const trailing=new Uint8Array(b.length+4);trailing.set(b);assert.equal(policy.validateCanonicalWav(trailing),false);
 const long=new Uint8Array(policy.MAX_WAV_BYTES+2);assert.equal(policy.validateCanonicalWav(long),false);
 assert.equal(policy.validateCanonicalWav(policy.encodeCanonicalPcm(new Float32Array(48000*20),48000)),true);assert.throws(()=>policy.encodeCanonicalPcm(new Float32Array(10),48000));
});
test("free-only exact approved account and conservative combined reservation math",()=>{
 assert.equal(policy.cloudSpeechApproved(cfg,env),true);for(const e of [{},{...env,STYLE_CLOUD_SPEECH_ENABLED:"false"},{...env,STYLE_PAID_PROVIDER_APPROVED:"true"},{...env,STYLE_CLOUD_SPEECH_FREE_APPROVED_ACCOUNT:"b".repeat(32)},{...env,STYLE_CLOUDFLARE_FREE_APPROVED_ACCOUNT:"b".repeat(32)}])assert.equal(policy.cloudSpeechApproved(cfg,e),false);
 for(const c of [{...cfg,textReady:false},{...cfg,imageReady:false},{...cfg,textModel:"other"},{...cfg,imageProvider:"openai"},{...cfg,cfg:{...cfg.cfg,style_cloudflare_free_confirmed:"false"}},{...cfg,cfg:{...cfg.cfg,style_cloudflare_token:""}}])assert.equal(policy.cloudSpeechApproved(c,env),false);
 assert.equal(policy.reservedNeurons(20,15,10),8000);assert.throws(()=>policy.reservedNeurons(-1,0,0));
});
test("provider one fixed direct REST call, no context, no retry or raw errors",async()=>{
 let calls=0,fail=false;
 const provider=load("src/lib/cloud-speech.server.ts",{"node:crypto":crypto,"@/lib/db/pool":{},"@/lib/plans":{},"@/lib/style-assist-provider":{StyleProviderError},"@/lib/cloud-speech-policy":policy,"@/lib/cloud-speech-budget.server":budget},env,async(url,opts)=>{
  calls++;assert.equal(url,"https://api.cloudflare.com/client/v4/accounts/"+account+"/ai/run/@cf/openai/whisper-large-v3-turbo");assert.equal(opts.redirect,"error");const data=JSON.parse(opts.body);
  assert.equal(data.task,"transcribe");assert.equal(data.language,"en");assert.equal(policy.validateCanonicalWav(Buffer.from(data.audio,"base64")),true);assert.equal(data.customerId,undefined);assert.equal(data.userId,undefined);assert.equal(data.prompt,undefined);
  return fail?Response.json({error:"private upstream detail"},{status:502}):Response.json({success:true,result:{text:"How many orders are overdue?",segments:[{text:"never returned"}]}});
 });
 assert.equal(await provider.transcribeCloudSpeech(cfg,wav(),new AbortController().signal),"How many orders are overdue?");assert.equal(calls,1);
 fail=true;await assert.rejects(provider.transcribeCloudSpeech(cfg,wav(),new AbortController().signal),e=>e.status===502&&!e.message.includes("private upstream detail"));assert.equal(calls,2);
 await assert.rejects(provider.transcribeCloudSpeech({...cfg,textReady:false},wav(),new AbortController().signal));assert.equal(calls,2);const cancelled=new AbortController();cancelled.abort();await assert.rejects(provider.transcribeCloudSpeech(cfg,wav(),cancelled.signal));assert.equal(calls,2);
});
test("route privacy, CSRF, exact consent/type/size, eligibility, reservation and uncertain failure",async()=>{
 let ctx=null,enabled=true,available=true,reserved=0,transcribed=0,released=0,fail=false;
 const service={cloudSpeechReady:()=>enabled,speechAvailability:async()=>({enabled,available}),reserveCloudSpeech:async()=>{reserved++;return {day:"today",lease:"local"}},releaseCloudSpeech:async()=>{released++},transcribeCloudSpeech:async(c,b)=>{transcribed++;assert.equal(policy.validateCanonicalWav(b),true);if(fail)throw new StyleProviderError(502,"Unavailable");return "Show orders"}};
 const deps={"@/lib/db/session":{getTenant:async()=>ctx},"@/lib/invitation-origin":{isInvitationOriginAllowed:r=>r.headers.get("origin")==="https://sewsiness.com"},"@/lib/style-assist-provider":{styleConfiguration:async()=>cfg,StyleProviderError},"@/lib/cloud-speech-policy":policy,"@/lib/cloud-speech.server":service};
 const r=load("src/app/api/studio-assistant/speech/route.ts",deps,env),req=(b=wav(),headers={})=>new Request("https://sewsiness.com/api/studio-assistant/speech",{method:"POST",headers:{origin:"https://sewsiness.com","content-type":"audio/wav","x-sewsiness-audio-consent":"yes",...headers},body:b});
 assert.equal((await r.POST(req())).status,401);ctx={shopId:"private",userId:"private",role:"madam"};for(const h of [{origin:"https://evil.invalid"},{"sec-fetch-site":"cross-site"},{"x-sewsiness-audio-consent":"no"},{"content-type":"audio/webm"}])assert.equal((await r.POST(req(wav(),h))).status,403);
 assert.equal((await r.POST(req(new Uint8Array(20)))).status,400);assert.equal((await r.POST(req(wav(),{"content-length":"999999"}))).status,400);assert.equal((await r.POST(req(new Uint8Array(policy.MAX_WAV_BYTES+1)))).status,400);assert.equal(reserved,0);
 enabled=false;assert.equal((await r.POST(req())).status,503);enabled=true;available=false;assert.equal((await r.POST(req())).status,429);available=true;assert.equal(reserved,0);
 const out=await r.POST(req());assert.equal(out.headers.get("cache-control"),"private, no-store");assert.equal((await out.json()).text,"Show orders");assert.equal(reserved,1);assert.equal(released,1);
 fail=true;assert.equal((await r.POST(req())).status,502);assert.equal(reserved,2);assert.equal(transcribed,2);assert.equal(released,1,"uncertain lease held");
 const off=load("src/app/api/studio-assistant/speech/route.ts",deps,{});assert.equal((await off.GET(new Request("https://sewsiness.com"))).status,200);assert.equal((await off.POST(req())).status,503);assert.equal(reserved,2);
});
const dbUrl=process.env.CLOUD_SPEECH_FIXTURE_DB;
test("real disposable PG: fresh role/membership/plan, atomic combined cap, lease/cooldown, no recredit, disabled-after-use cap",{skip:!dbUrl},async()=>{
 const u=new URL(dbUrl);assert.ok(["localhost","127.0.0.1"].includes(u.hostname));assert.equal(u.pathname,"/cloud_speech_fixture");
 const {Pool}=require("pg"),pool=new Pool({connectionString:dbUrl,max:12});const [a,b,owner,worker,invited,other]=Array.from({length:6},crypto.randomUUID);
 try{
 await pool.query(`create schema private;revoke all on schema private from public;create role anon;create role authenticated;
 create table shops(id uuid primary key,plan text,trial_ends_at timestamptz,academy_paid_until timestamptz,suspended_at timestamptz);
 create table profiles(id uuid primary key,shop_id uuid,role text,is_active boolean);
 create table studio_memberships(user_id uuid,shop_id uuid,role text,status text,unique(user_id,shop_id));
 create table system_menu_settings(menu_key text primary key,enabled boolean);
 create table system_role_access(role text,menu_key text,can_view boolean,can_edit boolean,primary key(role,menu_key));`);
 await pool.query(fs.readFileSync("db/migrations/20270215_style_assist_usage.sql","utf8"));await pool.query(fs.readFileSync("db/migrations/20270218_mobile_speech_usage.sql","utf8"));
 await pool.query("insert into shops values($1,'enterprise',null,null,null),($2,'enterprise',null,null,null)",[a,b]);
 for(const [id,shop,role,status] of [[owner,a,"madam","active"],[worker,a,"staff","active"],[invited,a,"staff","invited"],[other,b,"madam","active"]]){await pool.query("insert into profiles values($1,$2,$3,true)",[id,shop,role]);await pool.query("insert into studio_memberships values($1,$2,$3,$4)",[id,shop,role,status]);}
 const deps={"node:crypto":crypto,"@/lib/db/pool":{getPool:()=>pool},"@/lib/plans":{getPlanEntitlements:(plan,expiry)=>({canWrite:()=>plan!=="trial"||new Date(expiry)>new Date()})},"@/lib/style-assist-provider":{StyleProviderError},"@/lib/cloud-speech-policy":policy,"@/lib/cloud-speech-budget.server":budget};
 const server=load("src/lib/cloud-speech.server.ts",deps,env),context=(id,shop,role)=>({userId:id,shopId:shop,role}),own=context(owner,a,"madam"),staff=context(worker,a,"staff"),boss=context(other,b,"madam");
 assert.equal((await server.speechAvailability(own,cfg)).enabled,true);assert.equal((await server.speechAvailability(staff,cfg)).enabled,false);assert.equal((await server.speechAvailability(context(invited,a,"staff"),cfg)).enabled,false);assert.equal((await server.speechAvailability(context(owner,b,"madam"),cfg)).enabled,false);
 await pool.query("insert into system_role_access values('staff','style-assist',true,true)");assert.equal((await server.speechAvailability(staff,cfg)).enabled,true);
 const attempts=await Promise.allSettled(Array.from({length:8},()=>server.reserveCloudSpeech(own,cfg)));assert.equal(attempts.filter(a=>a.status==="fulfilled").length,1);const first=attempts.find(a=>a.status==="fulfilled").value;
 await assert.rejects(server.reserveCloudSpeech(staff,cfg),{status:429});
 await server.releaseCloudSpeech(own,first);await assert.rejects(server.reserveCloudSpeech(own,cfg),{status:429});
 const day=first.day;assert.equal((await budget.sharedFreeBudget(pool,day)).remaining,8480);
 await pool.query("update private.style_speech_shop_daily set last_started_at=now()-interval '30s'");for(let i=0;i<3;i++){const lease=await server.reserveCloudSpeech(own,cfg);await server.releaseCloudSpeech(own,lease);await pool.query("update private.style_speech_shop_daily set last_started_at=now()-interval '30s'");}
 await assert.rejects(server.reserveCloudSpeech(own,cfg),{status:429});assert.equal((await pool.query("select used from private.style_speech_platform_daily")).rows[0].used,4);
 // All prior style attempts including before activation contribute to aggregate.
 await pool.query("insert into private.style_assist_platform_daily_usage values($1,'text',20),($1,'image',18)",[day]);
 const total=await budget.sharedFreeBudget(pool,day);assert.equal(total.remaining,20);const last=await server.reserveCloudSpeech(boss,cfg);await server.releaseCloudSpeech(boss,last);assert.equal((await budget.sharedFreeBudget(pool,day)).remaining,0);assert.equal((await budget.sharedBudgetIfActive(pool,day,false)).canReserve("text"),false);
 // Actual style reserve shares the same advisory lock and won't debit monthly counters.
 const style=load("src/lib/style-assist.server.ts",{"node:crypto":crypto,"@/lib/account-consent.server":{},"@/lib/db/pool":{getPool:()=>pool},"@/lib/role-access.server":{},"@/lib/plans":{},"@/lib/studio-trial":{},"@/lib/style-assist-policy":{configuredCount:()=>100},"@/lib/style-assist-provider":{StyleProviderError},"@/lib/cloud-speech-policy":policy,"@/lib/cloud-speech-budget.server":budget},env);
 await assert.rejects(style.reserveStyleAttempt(boss,"enterprise",cfg,"text"),{status:429});assert.equal((await pool.query("select count(*)::int as n from private.style_assist_paid_usage")).rows[0].n,0);
 await pool.query("update studio_memberships set status='removed' where user_id=$1",[worker]);assert.equal((await server.speechAvailability(staff,cfg)).enabled,false);
 await pool.query("update shops set plan='trial',trial_ends_at='2020-01-01' where id=$1",[a]);assert.equal((await server.speechAvailability(own,cfg)).enabled,false);
 await pool.query("update shops set suspended_at=now() where id=$1",[b]);assert.equal((await server.speechAvailability(boss,cfg)).enabled,false);
 const secure=(await pool.query("select has_table_privilege('anon','private.style_speech_shop_daily','select') as a,has_table_privilege('authenticated','private.style_speech_platform_daily','select') as b")).rows[0];assert.equal(secure.a,false);assert.equal(secure.b,false);
 }finally{await pool.end();}
});
