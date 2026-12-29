const {test}=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs"),vm=require("node:vm"),ts=require("typescript"),crypto=require("node:crypto");
const load=(path,deps={})=>{const m={exports:{}};vm.runInNewContext(ts.transpileModule(fs.readFileSync(path,"utf8"),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText,{module:m,exports:m.exports,require:k=>{assert.ok(Object.hasOwn(deps,k),k);return deps[k]},Response,Request,TextDecoder,TextEncoder,crypto:crypto.webcrypto,Uint8Array,console},{filename:path});return m.exports;};
const policy=load("src/lib/account-consent-policy.ts",{zod:require("zod")}),plain=x=>JSON.parse(JSON.stringify(x));
const values={versions:policy.CONSENT_VERSIONS,termsAccepted:true,privacyAcknowledged:true,adultConfirmed:false,choices:{...policy.emptyAIChoices}},adult={...values,adultConfirmed:true,choices:{...values.choices,aiText:true}};
const id=()=>crypto.randomUUID(),scope=c=>crypto.createHash("sha256").update(`account-ai-consent:${c.userId}:${c.shopId}`).digest("hex"),ctx={userId:id(),shopId:id(),role:"madam"};
const record=(v=adult)=>({revision:id(),termsVersion:v.versions.terms,privacyVersion:v.versions.privacy,aiVersion:v.versions.ai,adultConfirmed:v.adultConfirmed,choices:v.choices,recordedAt:new Date().toISOString()});
test("registration allows all AI declined, requires policy acknowledgement, no unknown adult, trainee, extra content or foreign version",()=>{
 assert.ok(policy.validatePersonalConsent(values,"madam"));assert.ok(policy.validatePersonalConsent(adult,"madam"));assert.ok(policy.validatePersonalConsent({...values,adultConfirmed:true},"staff"));
 for(const bad of [null,{...values,termsAccepted:false},{...values,privacyAcknowledged:false},{...values,choices:{...values.choices,aiText:true}},{...adult,versions:{...adult.versions,ai:"old"}},{...adult,customer:"Alice"},{...adult,choices:{...adult.choices,audio:"raw"}}])assert.equal(policy.validatePersonalConsent(bad,"madam"),null);
 assert.equal(policy.validatePersonalConsent(adult,"trainee"),null);assert.equal(policy.validatePersonalConsent({...values,adultConfirmed:true},"trainee"),null);assert.ok(policy.validatePersonalConsent(values,"trainee"));
});
test("standing exact purpose/provider/current version/current revision, revoke and client scope",async()=>{
 const r=record();assert.equal(policy.standingPermission(r,"madam","aiText","cloudflare",r.revision),true);
 for(const [rr,role,p,provider,rev] of [[r,"madam","aiDesign","cloudflare",r.revision],[r,"madam","aiText","openai",r.revision],[r,"trainee","aiText","cloudflare",r.revision],[r,"madam","aiText","cloudflare",id()],[{...r,aiVersion:"old"},"madam","aiText","cloudflare",r.revision],[{...r,adultConfirmed:false},"madam","aiText","cloudflare",r.revision],[null,"madam","aiText","cloudflare",r.revision]])assert.equal(policy.standingPermission(rr,role,p,provider,rev),false);
 assert.equal(policy.currentConsent(null,"madam").adultEligible,false);
 const state={scope:scope(ctx),versions:policy.CONSENT_VERSIONS,record:r,...policy.currentConsent(r,"madam"),eligibleRole:true};
 assert.equal((await policy.validateAccountConsentState(state,ctx.userId,ctx.shopId,"madam")).choices.aiText,true);
 await assert.rejects(policy.validateAccountConsentState(state,id(),ctx.shopId,"madam"));await assert.rejects(policy.validateAccountConsentState(state,ctx.userId,id(),"madam"));
 assert.equal((await policy.validateAccountConsentState(state,ctx.userId,ctx.shopId,"trainee")).choices.aiText,false);
});
test("route authenticated self-only, origin, stale and withdrawal without accepting new policy",async()=>{
 let active=null,store=new Map();
 const service={accountConsentScope:scope,accountConsentState:async c=>{const r=store.get(scope(c))??null;return {scope:scope(c),versions:policy.CONSENT_VERSIONS,record:r,...policy.currentConsent(r,c.role)}},saveAccountConsent:async(c,rev,v)=>{const old=store.get(scope(c))??null;if((old?.revision??null)!==rev)return null;const next=record(v);store.set(scope(c),next);return next;},withdrawAccountConsent:async(c,rev)=>{const old=store.get(scope(c));if(old?.revision!==rev)return null;const next={...old,revision:id(),adultConfirmed:false,choices:{...policy.emptyAIChoices}};store.set(scope(c),next);return next;}};
 const route=load("src/app/api/auth/account-consent/route.ts",{"@/lib/db/session":{getTenant:async()=>active},"@/lib/invitation-origin":{isInvitationOriginAllowed:r=>r.headers.get("origin")==="https://sewsiness.com"},"@/lib/account-consent-policy":policy,"@/lib/account-consent.server":service});
 const req=(method,body,origin="https://sewsiness.com")=>new Request("https://sewsiness.com/api",{method,headers:{origin,"content-type":"application/json"},...(body?{body:JSON.stringify(body)}:{})});
 assert.equal((await route.GET(req("GET"))).status,401);active=ctx;
 assert.equal((await(await route.GET(req("GET"))).json()).record,null);
 const body={scope:scope(ctx),expectedRevision:null,consent:adult};
 assert.equal((await route.PUT(req("PUT",body,"https://elsewhere.invalid"))).status,403);
 assert.equal((await route.PUT(req("PUT",{...body,userId:id()}))).status,400);
 const response=await route.PUT(req("PUT",body));assert.equal(response.status,200);assert.match(response.headers.get("cache-control"),/no-store/);const saved=(await response.json()).record;
 assert.equal((await route.PUT(req("PUT",body))).status,409);
 for(const other of [{...ctx,userId:id()},{...ctx,shopId:id()}]){active=other;assert.equal((await route.PUT(req("PUT",body))).status,409);assert.equal((await route.DELETE(req("DELETE",{scope:scope(ctx),expectedRevision:saved.revision}))).status,409);}
 active={...ctx,role:"trainee"};assert.equal((await route.PUT(req("PUT",{...body,expectedRevision:saved.revision}))).status,403);active=ctx;
 store.set(scope(ctx),{...saved,termsVersion:"old"});assert.equal((await route.DELETE(req("DELETE",{scope:scope(ctx),expectedRevision:saved.revision}))).status,200);assert.equal((await(await route.GET(req("GET"))).json()).adultEligible,false);
});
const db=process.env.ACCOUNT_CONSENT_FIXTURE_DB;
test("isolated actual PostgreSQL receipts, tenant/role, revision races, old version, withdrawal and membership revocation",{skip:!db},async()=>{
 const u=new URL(db);assert.equal(u.hostname,"127.0.0.1");assert.equal(u.pathname,"/account_consent_fixture");
 const {Pool}=require("pg"),pool=new Pool({connectionString:db,max:5}),[user,other,shop,shop2]=[id(),id(),id(),id()];
 try{
 await pool.query(`create schema private;create schema auth;create role anon;create role authenticated;create table auth.users(id uuid primary key,banned_until timestamptz);create table public.shops(id uuid primary key,suspended_at timestamptz);create table public.profiles(id uuid primary key,shop_id uuid,role text,is_active boolean);create table public.studio_memberships(user_id uuid,shop_id uuid,role text,status text,unique(user_id,shop_id));`);
 await pool.query(fs.readFileSync("db/migrations/20270220_account_ai_consent.sql","utf8"));
 await pool.query("insert into auth.users(id) values($1),($2);",[user,other]);await pool.query("insert into shops(id) values($1),($2)",[shop,shop2]);await pool.query("insert into profiles values($1,$2,'madam',true),($3,$2,'staff',true)",[user,shop,other]);await pool.query("insert into studio_memberships values($1,$2,'madam','active'),($1,$3,'madam','active'),($4,$2,'staff','active')",[user,shop,shop2,other]);
 const srv=load("src/lib/account-consent.server.ts",{"node:crypto":crypto,"@/lib/db/pool":{getPool:()=>pool},"@/lib/account-consent-policy":policy});
 const owner={userId:user,shopId:shop,role:"madam"},staff={userId:other,shopId:shop,role:"staff"},second={userId:user,shopId:shop2,role:"madam"};
 const client=await pool.connect();try{await client.query("begin");await srv.recordRegistrationConsent(client,user,shop,values);await client.query("commit");}finally{client.release();}
 assert.equal((await srv.accountConsentState(owner)).adultEligible,false);assert.equal(await srv.readAccountConsent(staff),null);assert.equal(await srv.readAccountConsent(second),null);
 const first=await srv.readAccountConsent(owner),saved=await srv.saveAccountConsent(owner,first.revision,adult);assert.ok(saved);assert.equal(await srv.hasCurrentStandingConsent(owner,"aiText","cloudflare",saved.revision),true);
 assert.equal(await srv.hasCurrentStandingConsent(staff,"aiText","cloudflare",saved.revision),false);assert.equal(await srv.hasCurrentStandingConsent(owner,"aiText","openai",saved.revision),false);
 const races=await Promise.all([srv.saveAccountConsent(owner,saved.revision,adult),srv.saveAccountConsent(owner,saved.revision,{...adult,choices:{...adult.choices,aiDesign:true}})]);assert.equal(races.filter(Boolean).length,1);
 const current=await srv.readAccountConsent(owner);await pool.query("update private.account_ai_consent set ai_version='old' where user_id=$1 and shop_id=$2",[user,shop]);assert.equal(await srv.hasCurrentStandingConsent(owner,"aiText","cloudflare",current.revision),false);
 assert.ok(await srv.withdrawAccountConsent(owner,current.revision));assert.equal((await srv.accountConsentState(owner)).adultEligible,false);
 const next=await srv.saveAccountConsent(owner,(await srv.readAccountConsent(owner)).revision,adult);await pool.query("update studio_memberships set status='removed' where user_id=$1 and shop_id=$2",[user,shop]);assert.equal(await srv.hasCurrentStandingConsent(owner,"aiText","cloudflare",next.revision),false);
 const reduced=(await pool.query("select adult_confirmed,ai_text from private.account_ai_consent where user_id=$1 and shop_id=$2",[user,shop])).rows[0];assert.deepEqual(reduced,{adult_confirmed:false,ai_text:false});
 const notes=(await pool.query("select source from private.account_ai_consent_receipts where user_id=$1 and shop_id=$2",[user,shop])).rows.map(x=>x.source);assert.ok(notes.includes("registration")&&notes.includes("settings")&&notes.includes("withdrawal")&&notes.includes("membership-change"));
 const perms=(await pool.query("select relrowsecurity,has_table_privilege('anon','private.account_ai_consent','select') a,has_table_privilege('authenticated','private.account_ai_consent_receipts','select') b from pg_class where oid='private.account_ai_consent'::regclass")).rows[0];assert.deepEqual(perms,{relrowsecurity:true,a:false,b:false});
 }finally{await pool.end();}
});
