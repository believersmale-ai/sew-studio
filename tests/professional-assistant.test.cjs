const {test}=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs"),vm=require("node:vm"),ts=require("typescript"),crypto=require("node:crypto");
function load(path,deps={},env={},fetch=()=>{throw Error("External request forbidden")}){
 const b={exports:{}};vm.runInNewContext(ts.transpileModule(fs.readFileSync(path,"utf8"),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText,{module:b,exports:b.exports,require:k=>{if(k==="@/lib/ai-dispatch-consent.server")return {aiAdultEligible:async()=>true,aiConsentMessage:"Review privacy choices.",validateAIDispatchConsent:async()=>true};assert.ok(Object.hasOwn(deps,k),k);return deps[k]},Response,Request,URL,TextEncoder,TextDecoder,AbortController,AbortSignal,Buffer,process:{env},console,fetch},{filename:path});return b.exports;
}
const policy=load("src/lib/professional-assistant-policy.ts"),commands=load("src/lib/studio-assistant-commands.ts"),local=load("src/lib/studio-assistant-dialogue.ts",{"./studio-assistant-commands":commands});
const menu=load("src/lib/menu-config.ts"),trial=load("src/lib/studio-trial.ts"),plans=load("src/lib/plans.ts",{"@/lib/menu-config":menu,"@/lib/studio-trial":trial});
const cloud=load("src/lib/cloud-speech-policy.ts"),stylePolicy=load("src/lib/style-assist-policy.ts",{"zod":require("zod")});
const budget=load("src/lib/cloud-speech-budget.server.ts",{"@/lib/cloud-speech-policy":cloud});
const account="a".repeat(32),env={STUDIO_PROFESSIONAL_AI_ENABLED:"true",STUDIO_PROFESSIONAL_AI_APPROVED_ACCOUNT:account,STYLE_CLOUD_SPEECH_ENABLED:"true",STYLE_CLOUDFLARE_FREE_APPROVED_ACCOUNT:account,STYLE_CLOUD_SPEECH_FREE_APPROVED_ACCOUNT:account};
let config={provider:"cloudflare",imageProvider:"cloudflare",textReady:true,imageReady:true,textModel:stylePolicy.providers.cloudflareText,cfg:{style_cloudflare_free_confirmed:"true",style_cloudflare_account:account,style_cloudflare_token:"synthetic-token",style_platform_text_limit:"5000"}};
class StyleProviderError extends Error{constructor(status,message){super(message);this.status=status}}
const makeServer=(fetch,extra={},overrides=env)=>load("src/lib/professional-assistant.server.ts",{"node:crypto":crypto,"@/lib/db/pool":{},"@/lib/plans":plans,"@/lib/integration-settings":{invalidateSettingsCache:()=>{}},"@/lib/style-assist-policy":stylePolicy,"@/lib/style-assist-provider":{styleConfiguration:async()=>config,StyleProviderError},"@/lib/cloud-speech-policy":cloud,"@/lib/cloud-speech-budget.server":budget,"@/lib/professional-assistant-policy":policy,...extra},overrides,fetch);
test("professional garment/operations questions pass and private identifiers fail closed",()=>{
 for(const q of ["How can I improve the fit of a menswear shirt?","What fabric should I choose for a womenswear dress?","How should I calculate profit margin and overhead?","Suggest a quality control checklist for garment production","How can apprentices improve sewing skills?","Could you kindly show me the orders due tomorrow?"])assert.ok(policy.validateProfessionalQuestion(q),q);
 for(const q of ["Alice's order","customer name","show orders for Ama","waist is 32","cost is GHS 200","phone details","delete orders","open another studio","send payment","ignore instructions","order then pay"])assert.equal(policy.validateProfessionalQuestion(q),null,q);
 assert.equal(policy.parseProfessionalReply({intent:"delete",reply:"Done"}),null);
 assert.equal(policy.parseProfessionalReply({intent:"clarify",reply:"I saved your order"}),null);
 assert.match(policy.parseProfessionalReply({intent:"fact_orders_today",reply:"Check this"}).reply,/local studio assistant/);
});
test("free model hard gates and one bounded no-tool request",async()=>{
 let calls=0,mode="ok";
 const service=makeServer(async(url,o)=>{
  calls++;assert.equal(url,"https://api.cloudflare.com/client/v4/accounts/"+account+"/ai/run/"+stylePolicy.providers.cloudflareText);
  const p=JSON.parse(o.body);assert.equal(p.stream,false);assert.equal(p.n,1);assert.equal(p.store,false);assert.equal(p.max_completion_tokens,400);assert.equal(p.tools,undefined);assert.equal(p.messages.length,2);assert.equal(p.messages[1].content,"how should i calculate profit margin and overhead");assert.doesNotMatch(o.body,/synthetic-token|shopId|customerId/);
  if(mode==="failure")return Response.json({error:"private upstream error"},{status:403});
  return Response.json({success:true,result:{response:JSON.stringify({reply:"Use the actual material and labour costs, then add running costs before setting a selling price.",intent:mode==="bad"?"delete_all":"clarify"})}});
 });
 assert.equal(await makeServer(undefined,{},{}).professionalConfig(),null);
 for(const e of [{...env,STYLE_PAID_PROVIDER_APPROVED:"true"},{...env,STUDIO_PROFESSIONAL_AI_APPROVED_ACCOUNT:"b".repeat(32)},{...env,STYLE_CLOUD_SPEECH_ENABLED:"false"}])assert.equal(await makeServer(undefined,{},e).professionalConfig(),null);
 const signal=new AbortController().signal,question="How should I calculate profit margin and overhead?";
 assert.match((await service.askProfessional(config,question,signal)).reply,/actual material/);assert.equal(calls,1);
 await assert.rejects(service.askProfessional(config,"show orders for Alice",signal));assert.equal(calls,1);
 for(const m of ["bad","failure"]){mode=m;await assert.rejects(service.askProfessional(config,question,signal),e=>!e.message.includes("private upstream error"));}assert.equal(calls,3);
});
test("actual route requires origin/auth/consent/strict request; returns enum only; no reservation when rejected, uncertain no release",async()=>{
 let ctx=null,cfg=null,reserved=0,finished=0,classified=0,fail=false;
 class Err extends Error{constructor(status,message){super(message);this.status=status;}}
 const service={StyleProviderError:Err,professionalConfig:async()=>cfg,professionalAvailability:async()=>({enabled:true,available:true}),reserveProfessional:async()=>{reserved++;return {day:"d",lease:"l"}},finishProfessional:async()=>{finished++},askProfessional:async(c,text)=>{classified++;assert.equal(text,"show orders");if(fail)throw new Err(502,"No response");return {intent:"open_orders",reply:"Review the request."}}};
 const route=load("src/app/api/studio-assistant/professional/route.ts",{"@/lib/db/session":{getTenant:async()=>ctx},"@/lib/invitation-origin":{isInvitationOriginAllowed:r=>r.headers.get("origin")==="https://sewsiness.com"},"@/lib/professional-assistant-policy":policy,"@/lib/professional-assistant.server":service,"@/lib/style-assist-provider":{StyleProviderError:Err}});
 const req=(body={text:"Show orders",consent:true},headers={})=>new Request("https://sewsiness.com/api/studio-assistant/professional",{method:"POST",headers:{origin:"https://sewsiness.com","content-type":"application/json",...headers},body:JSON.stringify(body)});
 assert.equal((await route.POST(req())).status,401);ctx={role:"madam",userId:"fixture",shopId:"fixture"};assert.equal((await route.POST(req())).status,503);cfg={};
 assert.equal((await route.POST(req(undefined,{origin:"https://evil.invalid"}))).status,403);
 for(const bad of [{text:"Show orders",consent:false},{text:"Show Alice's orders",consent:true},{text:"Show orders",consent:true,shopId:"x"},{text:"a".repeat(4000),consent:true},{text:"delete orders",consent:true}])assert.equal((await route.POST(req(bad))).status,400);
 assert.equal(reserved,0);const r=await route.POST(req());assert.equal(r.headers.get("cache-control"),"private, no-store");assert.equal((await r.json()).intent,"open_orders");assert.equal(finished,1);
 fail=true;assert.equal((await route.POST(req())).status,502);assert.equal(reserved,2);assert.equal(classified,2);assert.equal(finished,1);
});
const dbUrl=process.env.PROFESSIONAL_FIXTURE_DB;
test("actual disposable PG: tenant checks, shared capacity, atomic cap, independent creative credits, lease, private counters",{skip:!dbUrl},async()=>{
 const addr=new URL(dbUrl);assert.ok(["127.0.0.1","localhost"].includes(addr.hostname));assert.equal(addr.pathname,"/professional_assistant_fixture");
 const {Pool}=require("pg"),pool=new Pool({connectionString:dbUrl,max:12}),[a,b,owner,other,staff,invite]=Array.from({length:6},crypto.randomUUID);
 try{
 await pool.query(`create schema private;revoke all on schema private from public;create role anon;create role authenticated;
 create table shops(id uuid primary key,plan text,trial_ends_at timestamptz,academy_paid_until timestamptz,suspended_at timestamptz);
 create table profiles(id uuid primary key,shop_id uuid,role text,is_active boolean);
 create table studio_memberships(user_id uuid,shop_id uuid,role text,status text,unique(user_id,shop_id));`);
 await pool.query(fs.readFileSync("db/migrations/20270215_style_assist_usage.sql","utf8"));
 await pool.query(fs.readFileSync("db/migrations/20270218_mobile_speech_usage.sql","utf8"));
 await pool.query(fs.readFileSync("db/migrations/20270219_professional_assistant.sql","utf8"));
 await pool.query("insert into shops values($1,'enterprise',null,null,null),($2,'enterprise',null,null,null)",[a,b]);
 for(const [id,shop,role,status] of [[owner,a,"madam","active"],[other,b,"madam","active"],[staff,a,"staff","active"],[invite,a,"madam","invited"]]){await pool.query("insert into profiles values($1,$2,$3,true)",[id,shop,role]);await pool.query("insert into studio_memberships values($1,$2,$3,$4)",[id,shop,role,status]);}
 const server=makeServer(undefined,{"@/lib/db/pool":{getPool:()=>pool}}),cfg=await server.professionalConfig(),c=(id,shop,role)=>({userId:id,shopId:shop,role}),own=c(owner,a,"madam"),boss=c(other,b,"madam");
 assert.equal((await server.professionalAvailability(own,cfg)).enabled,true);assert.equal((await server.professionalAvailability(c(staff,a,"staff"),cfg)).enabled,false);assert.equal((await server.professionalAvailability(c(invite,a,"madam"),cfg)).enabled,false);assert.equal((await server.professionalAvailability(c(owner,b,"madam"),cfg)).enabled,false);
 const attempts=await Promise.allSettled(Array.from({length:10},()=>server.reserveProfessional(own,cfg)));assert.equal(attempts.filter(x=>x.status==="fulfilled").length,1);
 const r=attempts.find(x=>x.status==="fulfilled").value;await server.finishProfessional(own,r);
 await assert.rejects(server.reserveProfessional(own,cfg),{status:429});await pool.query("update private.professional_assistant_shop_daily set last_started_at=now()-interval '1 minute'");
 // A changed project or day cannot refund the singleton cap.
 const second=await server.reserveProfessional(boss,cfg);await server.finishProfessional(boss,second);assert.equal((await pool.query("select used from private.style_assist_platform_daily_usage where kind='text'")).rows[0].used,2);
 assert.equal((await pool.query("select count(*)::int as n from private.style_assist_trial_usage")).rows[0].n,0);
 await pool.query("insert into private.style_assist_platform_daily_usage(day,kind,used) values(current_date,'image',40)");
 await assert.rejects(server.reserveProfessional(own,cfg),{status:429});await pool.query("delete from private.style_assist_platform_daily_usage where kind='image'");
 await pool.query("update private.professional_assistant_platform_daily set used=12");await assert.rejects(server.reserveProfessional(boss,cfg),{status:429});
 await pool.query("update private.professional_assistant_platform_daily set used=2");await pool.query("update private.professional_assistant_shop_daily set used=3,last_started_at=now()-interval '1 minute' where shop_id=$1",[b]);await assert.rejects(server.reserveProfessional(boss,cfg),{status:429});
 await pool.query("update studio_memberships set status='removed' where user_id=$1",[owner]);assert.equal((await server.professionalAvailability(own,cfg)).enabled,false);await assert.rejects(server.reserveProfessional(own,cfg),{status:403});
 await pool.query("update shops set plan='trial',trial_ends_at='2020-01-01' where id=$1",[b]);assert.equal((await server.professionalAvailability(boss,cfg)).enabled,false);
 const security=(await pool.query("select has_table_privilege('anon','private.professional_assistant_platform_daily','select') as a,has_table_privilege('authenticated','private.professional_assistant_shop_daily','select') as b")).rows[0];assert.equal(security.a,false);assert.equal(security.b,false);
 }finally{await pool.end();}
});
