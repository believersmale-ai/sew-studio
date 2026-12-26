const {test}=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs"),vm=require("node:vm"),ts=require("typescript"),{randomUUID}=require("node:crypto");
function load(path,deps={}){const b={exports:{}};vm.runInNewContext(ts.transpileModule(fs.readFileSync(path,"utf8"),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText,{module:b,exports:b.exports,require:k=>{assert.ok(Object.hasOwn(deps,k),k);return deps[k]},Request,Response,URL,TextEncoder,TextDecoder,Date,console},{filename:path});return b.exports;}
const policy=load("src/lib/compliance-policy.ts",{zod:require("zod")});
const registration={kind:"registration",key:"registration",revision:0,value:{status:"unknown",entity:"",contactRole:"",businessEmail:"",registrationRef:"",evidenceRef:"",registeredOn:"",renewBy:"",reviewed:false}};
const vendor={kind:"vendor",key:"sample-provider",revision:0,value:{name:"Sample Provider",purpose:"Application hosting",region:"",contract:"unknown",retention:"",status:"unverified",evidenceRef:"",reviewed:false}};
const check={kind:"checklist",key:"security",revision:0,value:{status:"reviewed",evidenceRef:"test-evidence-42",reviewed:true}};
const incident={kind:"incident",key:randomUUID(),revision:0,value:{category:"suspected_access",observedOn:"2026-01-01",severity:"unknown",status:"suspected",notification:"not_assessed",evidenceRef:"",reviewed:false}};
test("strict metadata, manual reviewed certificate state and evidence workflow",()=>{
 assert.ok(policy.mutationSchema.safeParse(registration).success);
 assert.equal(policy.mutationSchema.safeParse({...registration,value:{...registration.value,entity:"Fixture Legal Entity"}}).success,false);
 assert.equal(policy.mutationSchema.safeParse({...registration,value:{...registration.value,status:"registered"}}).success,false);
 assert.equal(policy.mutationSchema.safeParse({...registration,value:{...registration.value,secret:"something"}}).success,false);
 assert.equal(policy.mutationSchema.safeParse({...vendor,value:{...vendor.value,status:"reviewed",reviewed:true,evidenceRef:"proof"}}).success,false);
 assert.equal(policy.mutationSchema.safeParse({...check,value:{...check.value,evidenceRef:"https://secret.invalid"}}).success,false);
 assert.equal(policy.mutationSchema.safeParse({...incident,value:{...incident.value,status:"closed",reviewed:true,evidenceRef:"test"}}).success,false);
 assert.equal(policy.mutationSchema.safeParse({...incident,value:{...incident.value,customerName:"Example Person"}}).success,false);
 assert.equal(policy.allowsIncidentTransition(undefined,"closed"),false);assert.equal(policy.allowsIncidentTransition("suspected","contained"),false);assert.equal(policy.allowsIncidentTransition("suspected","assessing"),true);
});
test("API auth, explicit admin-only GET/PUT, origin, strict bounded input",async()=>{
 let session=null,writes=0,reads=0;class ComplianceError extends Error{constructor(status,message){super(message);this.status=status}}
 const route=load("src/app/api/admin/compliance/route.ts",{"@/lib/db/session":{getSystemAdminSession:async()=>session},"@/lib/invitation-origin":{isInvitationOriginAllowed:r=>r.headers.get("origin")==="https://sewsiness.com"},"@/lib/compliance-policy":policy,"@/lib/compliance.server":{ComplianceError,complianceSnapshot:async()=>{reads++;return {records:[],audit:[]}},saveCompliance:async()=>{writes++;return {revision:1}}}});
 const get=new Request("https://sewsiness.com/api/admin/compliance"),req=(value=registration,origin="https://sewsiness.com")=>new Request(get.url,{method:"PUT",headers:{origin,"Content-Type":"application/json"},body:JSON.stringify(value)});
 assert.equal((await route.GET(get)).status,401);session={adminId:"fixture",isSuper:false};assert.equal((await route.GET(get)).status,403);assert.equal((await route.PUT(req())).status,403);session.isSuper=true;
 assert.equal((await route.PUT(req(registration,"https://evil.invalid"))).status,403);assert.equal((await route.PUT(req({...registration,bad:"secret"}))).status,400);assert.equal((await route.PUT(req({large:"a".repeat(9000)}))).status,400);assert.equal(writes,0);
 const a=await route.PUT(req());assert.equal(a.status,200);assert.equal(a.headers.get("cache-control"),"private, no-store");assert.equal(writes,1);assert.equal((await route.GET(get)).status,200);assert.equal(reads,1);
});
const dbUrl=process.env.COMPLIANCE_FIXTURE_DB;
test("actual disposable Postgres: private permissions, revision lock, revoked role, append-only audit, redacted mirror",{skip:!dbUrl},async()=>{
 const u=new URL(dbUrl);assert.equal(u.hostname,"127.0.0.1");assert.equal(u.pathname,"/compliance_fixture");
 const {Pool}=require("pg"),pool=new Pool({connectionString:dbUrl}),[superId,delegate]=[randomUUID(),randomUUID()];
 try{
  await pool.query(`create schema private;create role anon;create role authenticated;create table public.system_admins(id uuid primary key,is_super boolean,disabled_at timestamptz);create table public.system_platform_audit_log(id uuid primary key default gen_random_uuid(),admin_id uuid,entity text,action text,details jsonb,created_at timestamptz default now());`);
  await pool.query(fs.readFileSync("db/migrations/20270223_compliance_centre.sql","utf8"));
  await pool.query("insert into system_admins values($1,true,null),($2,false,null)",[superId,delegate]);
  const server=load("src/lib/compliance.server.ts",{"@/lib/db/pool":{getPool:()=>pool},"@/lib/compliance-policy":policy});
  await assert.rejects(server.complianceSnapshot(delegate),{status:403});await assert.rejects(server.saveCompliance(delegate,registration),{status:403});
  const races=await Promise.allSettled([server.saveCompliance(superId,registration),server.saveCompliance(superId,registration)]);assert.equal(races.filter(x=>x.status==="fulfilled").length,1);assert.equal(races.find(x=>x.status==="rejected").reason.status,409);
  await server.saveCompliance(superId,vendor);await server.saveCompliance(superId,check);await server.saveCompliance(superId,incident);
  await assert.rejects(server.saveCompliance(superId,{...incident,revision:1,value:{...incident.value,status:"closed"}}),{status:400});
  const a=await server.complianceSnapshot(superId);assert.equal(a.records.length,4);assert.equal(a.audit.length,4);assert.equal(a.operationalEvidence.backupRestore,"not_verified");assert.ok(a.audit.every(x=>x.action.endsWith(".recorded")));
  await pool.query("insert into system_platform_audit_log(admin_id,entity,action,details) values($1,'integration_settings','integrations.updated','{\"secret\":\"synthetic-private\"}'),($1,'academy','academy.updated','{}')",[superId]);
  const b=await server.complianceSnapshot(superId);assert.equal(b.audit.length,5);assert.doesNotMatch(JSON.stringify(b.audit),/synthetic-private|secret/);
  for(const q of ["update private.compliance_audit set action='changed'","delete from private.compliance_audit","truncate private.compliance_audit"])await assert.rejects(pool.query(q),/append-only/);
  const priv=(await pool.query("select has_table_privilege('anon','private.compliance_records','select') as a,has_table_privilege('authenticated','private.compliance_audit','select') as b")).rows[0];assert.equal(priv.a,false);assert.equal(priv.b,false);
  await pool.query("update system_admins set disabled_at=now() where id=$1",[superId]);await assert.rejects(server.saveCompliance(superId,{...registration,revision:1}),{status:403});await assert.rejects(server.complianceSnapshot(superId),{status:403});
 }finally{await pool.end()}
});
