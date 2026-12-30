// Run only on a new disposable PostgreSQL cluster with this exact local DSN.
const assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path"),{randomUUID,randomBytes,createHash}=require("node:crypto"),{Pool}=require("pg");
const url=new URL(process.env.REFERENCE_IDS_TEST_DB);
assert.equal(process.env.REFERENCE_IDS_DISPOSABLE,"1");
assert.equal(url.hostname,"127.0.0.1");assert.equal(url.port,"57733");assert.equal(url.pathname,"/reference_ids_fixture");
const pool=new Pool({connectionString:url.href}),q=(s,a=[])=>pool.query(s,a);
const one=async(s,a=[])=>(await q(s,a)).rows[0];
const newId=()=>randomUUID();
const preview="11111111-1111-4111-8111-111111111111",other="22222222-2222-4222-8222-222222222222";
const migrateFile="20270310_studio_user_reference_ids.sql";
const tokenHash=s=>createHash("sha256").update(s).digest("hex");
// Exercise the real formatter without loading a live application pool.
const compiled=require("typescript").transpileModule(fs.readFileSync(path.resolve(__dirname,"../src/lib/reference-ids.server.ts"),"utf8"),{compilerOptions:{module:require("typescript").ModuleKind.CommonJS}}).outputText;
const helper={exports:{}};
new Function("require","module","exports",compiled)(name=>{assert.equal(name,"@/lib/db/pool");return {getPool(){throw new Error("No database pool in formatter unit test");}};},helper,helper.exports);
const format=(prefix,no)=>helper.exports.readableReference(prefix,String(no));
for (const prefix of ["ST","US"]){
 assert.equal(format(prefix,"1"),"SEW-"+prefix+"-0001");
 assert.equal(format(prefix,"9999"),"SEW-"+prefix+"-9999");
 assert.equal(format(prefix,"10000"),"SEW-"+prefix+"-10000");
 assert.equal(format(prefix,"9223372036854775807"),"SEW-"+prefix+"-9223372036854775807");
}

async function shop(id,name,created){
 await q("insert into public.shops(id,name,slug,created_at,trial_ends_at) values($1,$2,$3,$4,now()+interval '40 days')",[id,name,id,created]);
 await q("insert into public.settings(shop_id,studio_name,currency) values($1,$2,'GHS') on conflict(shop_id) do nothing",[id,name]);
}
async function account(shop,role,label,created,mentor){
 const id=newId(),email=id+"@example.invalid",token=randomBytes(32).toString("base64url");
 await q("insert into auth.users(id,email,created_at) values($1,$2,$3)",[id,email,created]);
 if(shop){
   await q("insert into public.profiles(id,email,full_name,role,shop_id,mentor_id) values($1,$2,$3,$4,$5,$6)",[id,email,label,role,shop,mentor||null]);
   await q("insert into public.studio_memberships(user_id,shop_id,role,status) values($1,$2,$3,'active') on conflict do nothing",[id,shop,role]);
 }
 await q("insert into private.sessions(token_hash,user_id,active_shop_id,expires_at) values($1,$2,$3,now()+interval '1 day')",[tokenHash(token),id,shop||null]);
 return {id,email,token,label,role,shop};
}
(async()=>{
 assert.equal((await one("select to_regclass('public.shops') as old")).old,null,"use a fresh fixture database");
 // Run every pre-existing migration before seeding records, then invoke the
 // actual application runner to prove its next deploy backfills the fixture.
 const client=await pool.connect();let count=0;
 try{
   await client.query("create schema private; revoke all on schema private from public; create table private.schema_migrations (name text primary key, applied_at timestamptz not null default now())");
   const dir=path.resolve(__dirname,"../db/migrations");
   for(const f of fs.readdirSync(dir).filter(f=>f.endsWith(".sql")).sort()){
    if(f===migrateFile)continue;
    try{await client.query(fs.readFileSync(path.join(dir,f),"utf8"));}catch(e){throw new Error(f+" "+e.message)}
    await client.query("insert into private.schema_migrations(name) values($1)",[f]);count++;
   }
 }finally{client.release();}
 // Insert in reverse chronological order, then test deterministic numbering.
 await shop(other,"Synthetic Other Studio","2026-11-03");await shop(preview,"Synthetic Esma Review","2026-11-01");
 const worker=await account(preview,"staff","Fixture Staff","2026-11-05"), owner=await account(preview,"madam","Fixture Owner","2026-11-01"), trainer=await account(preview,"trainer","Fixture Trainer","2026-11-03"),trainee=await account(preview,"trainee","Fixture Apprentice","2026-11-04",trainer.id),otherOwner=await account(other,"madam","Fixture Other Owner","2026-11-02");
 const admin=await account(null,"admin","Fixture System Admin","2026-11-06");
 await q("insert into public.system_admins(id,email,full_name,is_super,areas) values($1,$2,'Fixture System Admin',true,'{}')",[admin.id,admin.email]);
 const stable=async()=>({shops:(await q("select to_jsonb(s) as r from public.shops s order by id")).rows,profiles:(await q("select to_jsonb(p) as r from public.profiles p order by id")).rows});
 const before=await stable(); const {migrate}=await import("../scripts/migrate.mjs");await migrate(url.href);
 assert.deepEqual(await stable(),before,"existing operational records untouched");
 assert.equal((await one("select count(*)::int as n from private.schema_migrations")).n,count+1);
 assert.equal((await one("select count(*)::int from public.shops s left join private.studio_reference_ids r on s.id=r.shop_id where r.shop_id is null")).count,0);
 assert.equal((await one("select count(*)::int from auth.users u left join private.user_reference_ids r on u.id=r.user_id where r.user_id is null")).count,0);
 const studioNo=async id=>(await one("select reference_no from private.studio_reference_ids where shop_id=$1",[id])).reference_no;
 const userNo=async id=>(await one("select reference_no from private.user_reference_ids where user_id=$1",[id])).reference_no;
 assert.ok(BigInt(await studioNo(preview))<BigInt(await studioNo(other)));
 assert.ok(BigInt(await userNo(owner.id))<BigInt(await userNo(otherOwner.id)));assert.ok(BigInt(await userNo(trainee.id))<BigInt(await userNo(worker.id)));
 const studioRef=format("ST",await studioNo(preview)),otherRef=format("ST",await studioNo(other));
 for(const acc of [owner,worker,trainer,trainee,otherOwner,admin])acc.ref=format("US",await userNo(acc.id));
 await q("update public.shops set name='Synthetic Esma Review Renamed' where id=$1",[preview]);
 await q("update public.profiles set full_name='Fixture Owner Renamed' where id=$1",[owner.id]);
 assert.equal(format("ST",await studioNo(preview)),studioRef);assert.equal(format("US",await userNo(owner.id)),owner.ref);
 // Linked membership never creates a new global identity reference.
 const userCount=(await one("select count(*)::int as n from private.user_reference_ids")).n;
 await q("insert into public.studio_memberships(user_id,shop_id,role,status) values($1,$2,'staff','active')",[owner.id,other]);
 assert.equal((await one("select count(*)::int as n from private.user_reference_ids")).n,userCount);
 assert.equal(format("US",await userNo(owner.id)),owner.ref);
 await assert.rejects(q("update private.studio_reference_ids set reference_no=DEFAULT where shop_id=$1",[preview]),/immutable/i);
 await assert.rejects(q("update private.user_reference_ids set reference_no=DEFAULT where user_id=$1",[owner.id]),/immutable/i);
 // New, concurrent registrations produce unique references. Removed accounts
 // release their private mapping but numbers are not recycled.
 const batch=Array.from({length:12},newId);
 await Promise.all(batch.map(id=>q("insert into auth.users(id,email) values($1,$2)",[id,id+"@example.invalid"])));
 const batchNos=await Promise.all(batch.map(userNo));assert.equal(new Set(batchNos).size,batch.length);
 await q("delete from auth.users where id=$1",[batch[0]]);
 assert.equal((await q("select * from private.user_reference_ids where user_id=$1",[batch[0]])).rowCount,0);
 const born=newId();await q("insert into auth.users(id,email) values($1,$2)",[born,born+"@example.invalid"]);
 assert.ok(BigInt(await userNo(born))>batchNos.map(BigInt).reduce((a,b)=>a>b?a:b));
 const extraStudio=newId(),conn=await pool.connect();
 try{await conn.query("set role service_role");await conn.query("insert into public.shops(id,name,slug) values($1,'Synthetic Service Role Studio',$2)",[extraStudio,extraStudio]);}finally{await conn.query("reset role");conn.release();}
 assert.ok(BigInt(await studioNo(extraStudio))>BigInt(await studioNo(other)));
 await q("delete from public.shops where id=$1",[extraStudio]);
 assert.equal((await q("select * from private.studio_reference_ids where shop_id=$1",[extraStudio])).rowCount,0);
 const nextStudio=newId();await shop(nextStudio,"Synthetic New Studio","2026-11-05");assert.ok(BigInt(await studioNo(nextStudio))>BigInt(await studioNo(other)));
 // Exercise the real database allocation at the four-to-five-digit boundary.
 await q("select setval(pg_get_serial_sequence('private.studio_reference_ids','reference_no'),9998,true),setval(pg_get_serial_sequence('private.user_reference_ids','reference_no'),9998,true)");
 for(const expected of ["9999","10000"]){
  const boundaryStudio=newId(),boundaryUser=newId();
  await shop(boundaryStudio,"Synthetic Boundary Studio","2026-11-07");
  await q("insert into auth.users(id,email) values($1,$2)",[boundaryUser,boundaryUser+"@example.invalid"]);
  assert.equal(format("ST",await studioNo(boundaryStudio)),"SEW-ST-"+expected);
  assert.equal(format("US",await userNo(boundaryUser)),"SEW-US-"+expected);
  await q("delete from public.shops where id=$1",[boundaryStudio]);
  await q("delete from auth.users where id=$1",[boundaryUser]);
 }
 // Request roles cannot enumerate the reference registries, even when
 // service_role bypasses RLS elsewhere. No direct function privilege either.
 for(const role of ["anon","authenticated","service_role"]){
  const c=await pool.connect();
  try{await c.query("set role "+role);
   await assert.rejects(c.query("select * from private.user_reference_ids"),{code:"42501"});
   await assert.rejects(c.query("select * from private.studio_reference_ids"),{code:"42501"});
   assert.equal((await c.query("select has_function_privilege(current_user,(select p.oid from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='private' and p.proname='allocate_user_reference'), 'EXECUTE') as allowed")).rows[0].allowed,false);
  }finally{await c.query("reset role");c.release();}
 }
 await migrate(url.href);assert.equal(format("US",await userNo(owner.id)),owner.ref);
 console.log("PASS",count+1,"migrations, deterministic backfill, unchanged records, role privacy, concurrency, immutability, non-reuse, 9999/10000 width boundary and cross-studio account identity.");
 fs.writeFileSync(process.env.REFERENCE_IDS_FIXTURE_FILE,JSON.stringify({preview,other,studioRef,otherRef,owner,worker,trainer,trainee,otherOwner,admin},null,2),{mode:0o600});
})().catch(e=>{console.error(e);process.exitCode=1}).finally(()=>pool.end());
