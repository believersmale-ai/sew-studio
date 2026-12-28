"use strict";
const assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path"),{randomUUID}=require("node:crypto"),ts=require("typescript"),{Pool}=require("pg");
const url=new URL(process.env.QUALITY_CERT_TEST_DB||"");
assert.ok(["127.0.0.1","localhost"].includes(url.hostname)&&url.pathname==="/quality_cert_test","Disposable loopback database required");
const pool=new Pool({connectionString:url.href,max:12});let tenant=null;
const root=path.resolve(__dirname,".."),modules=new Map();
function load(rel){
 const file=path.join(root,"src",rel.endsWith(".ts")?rel:rel+".ts");if(modules.has(file))return modules.get(file).exports;
 const mod={exports:{}};modules.set(file,mod);
 const output=ts.transpileModule(fs.readFileSync(file,"utf8"),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,esModuleInterop:true}}).outputText;
 const req=name=>{
  if(name==="server-only")return {};
  if(name==="@/lib/db/session")return {getTenant:async()=>tenant};
  if(name==="@/lib/db/pool"||name==="./db/pool"||name==="./pool")return {getPool:()=>pool};
  if(name.startsWith("@/"))return load(name.slice(2));
  if(name.startsWith(".")){const p=path.resolve(path.dirname(file),name);if(p.endsWith(".mjs"))throw Error("Unexpected module "+p);return load(path.relative(path.join(root,"src"),p));}
  return require(name);
 };
 new Function("require","module","exports",output)(req,mod,mod.exports);return mod.exports;
}
const q=(sql,args=[])=>pool.query(sql,args),request=body=>new Request("https://fixture.invalid/api",{method:"POST",headers:{"Content-Type":"application/json","Sec-Fetch-Site":"same-origin"},body:JSON.stringify(body)}),params=id=>({params:Promise.resolve({id})});
async function main(){
 await q("create schema private; revoke all on schema private from public");
 const dir=path.join(root,"db/migrations"),files=fs.readdirSync(dir).filter(f=>f.endsWith(".sql")).sort(),qc="20270308_order_quality_certification.sql";
 for(const f of files.filter(f=>f<qc))await q(fs.readFileSync(path.join(dir,f),"utf8"));
 const addShop=async()=> (await q("insert into public.shops(name,slug,plan) values('Fixture studio',$1,'enterprise') returning id",[randomUUID()])).rows[0].id;
 const shop=await addShop(),other=await addShop(),solo=await addShop();
 async function person(shopId,role){const userId=randomUUID(),email=userId+"@example.invalid";await q("insert into auth.users(id,email) values($1,$2)",[userId,email]);await q("insert into public.profiles(id,shop_id,role,full_name,email) values($1,$2,$3,'Fixture person',$4)",[userId,shopId,role,email]);return{userId,shopId,role};}
 const owner=await person(shop,"madam"),trainer=await person(shop,"trainer"),staff=await person(shop,"staff"),outsider=await person(other,"madam"),soloOwner=await person(solo,"madam");
 async function order(shopId,staffId,status="In Production",stage="Quality Check"){
  const customer=(await q("insert into public.customers(shop_id,name) values($1,'Fixture customer') returning id",[shopId])).rows[0].id;
  return (await q("insert into public.orders(shop_id,customer_id,garment_design,order_date,status,production_stage,assigned_staff_id) values($1,$2,'Fixture garment',now(),$3,$4,$5) returning id",[shopId,customer,status,stage,staffId])).rows[0].id;
 }
 const legacy=await order(shop,staff.userId),legacyFail=await order(shop,staff.userId),historical=await order(shop,staff.userId,"Completed","Collected/Delivered");
 await q(fs.readFileSync(path.join(dir,qc),"utf8"));
 const cert=load("app/api/orders/[id]/quality-certification/route"),inspect=load("app/api/orders/[id]/quality/route"),officers=load("app/api/quality-officers/route");
 const call=async(actor,route,body,oid)=>{tenant=actor;const r=oid===undefined?await route.POST(request(body)):await route.POST(request(body),params(oid));return {status:r.status,data:await r.json()};};
 const get=async(actor,oid)=>{tenant=actor;const r=await cert.GET(new Request("https://fixture.invalid/api"),params(oid));return {status:r.status,data:await r.json()};};
 const pass=id=>({id:randomUUID(),checks:Array(6).fill("pass"),notes:""});
 const fail=()=>({id:randomUUID(),checks:["fail","pass","pass","pass","pass","pass"],notes:"Synthetic defect"});
 const certification=(view,reason="")=>({requestId:randomUUID(),inspectionId:view.latest.id,revision:view.revision,confirm:true,exceptionReason:reason});
 const release=id=>q("update public.orders set status='Ready',production_stage='Ready for Collection/Delivery' where id=$1",[id]);
 assert.equal((await q("select quality_certification_required from public.orders where id=$1",[legacy])).rows[0].quality_certification_required,false);
 await release(legacy);assert.equal((await q("select status from public.orders where id=$1",[historical])).rows[0].status,"Completed");
 assert.equal((await call(owner,inspect,fail(),legacyFail)).status,201);await assert.rejects(()=>release(legacyFail),/Quality inspection failed/);
 const o=await order(shop,staff.userId);assert.equal((await q("select quality_certification_required from public.orders where id=$1",[o])).rows[0].quality_certification_required,true);
 await assert.rejects(()=>release(o),/current passing quality inspection/);
 await assert.rejects(()=>q("update public.orders set quality_certification_required=false,status='Completed' where id=$1",[o]),/current passing quality inspection/);
 await assert.rejects(()=>q("update public.orders set production_log=jsonb_build_object('Final Approval',jsonb_build_object('state','skipped')) where id=$1",[o]),/current passing quality inspection/);
 assert.equal((await call(trainer,inspect,pass(),o)).status,201);let view=(await get(owner,o)).data;
 assert.equal(view.canCertify,true);await assert.rejects(()=>release(o),/quality certification is required/);
 assert.equal((await call(outsider,cert,certification(view),o)).status,404);
 assert.equal((await call(trainer,officers,{action:"grant",officerId:trainer.userId,confirm:true})).status,403);
 assert.equal((await call(owner,officers,{action:"grant",officerId:outsider.userId,confirm:true})).status,409);
 assert.equal((await call(owner,officers,{action:"grant",officerId:trainer.userId,confirm:true})).status,201);
 assert.equal((await call(trainer,cert,certification(view),o)).status,403); // own inspection cannot certify
 const approval=certification(view);assert.equal((await call(owner,cert,approval,o)).status,201);assert.equal((await call(owner,cert,approval,o)).status,200);
 assert.equal((await q("select status from public.orders where id=$1",[o])).rows[0].status,"In Production");
 await release(o);
 await assert.rejects(()=>q("update public.orders set garment_design='Changed garment' where id=$1",[o]),/Reopen production/);
 await q("update public.orders set status='In Production',production_stage='Quality Check' where id=$1",[o]);await assert.rejects(()=>release(o),/current passing quality inspection/);
 assert.equal((await call(owner,inspect,pass(),o)).status,201);view=(await get(trainer,o)).data;assert.equal(view.canCertify,true);assert.equal((await call(trainer,cert,certification(view),o)).status,201);
 assert.equal((await call(owner,officers,{action:"revoke",officerId:trainer.userId,confirm:true})).status,200);
 await assert.rejects(()=>release(o),/quality certification is required/);
 assert.equal((await call(owner,inspect,fail(),o)).status,201);await assert.rejects(()=>release(o),/Quality inspection failed/);
 const soloOrder=await order(solo,soloOwner.userId);assert.equal((await call(soloOwner,inspect,pass(),soloOrder)).status,201);const soloView=(await get(soloOwner,soloOrder)).data;assert.equal(soloView.exceptionRequired,true);assert.equal((await call(soloOwner,cert,certification(soloView),soloOrder)).status,403);assert.equal((await call(soloOwner,cert,certification(soloView,"Sole owner completed independent checklist and accepts accountability."),soloOrder)).status,201);
 // Race: one permitted release or one new inspection can win, never both.
 const race=await Promise.allSettled([release(soloOrder),q("insert into private.order_quality_inspections(order_id,inspector_id,inspector_name,checks,outcome,notes) values($1,$2,'Fixture', '[]','rework','Defect')",[soloOrder,soloOwner.userId])]);
 assert.equal(race.filter(r=>r.status==="fulfilled").length,1);
 const row=(await q("select status from public.orders where id=$1",[soloOrder])).rows[0];
 if(row.status!=="Ready")await assert.rejects(()=>release(soloOrder),/Quality inspection failed/);
 assert.equal((await q("select has_table_privilege('authenticated','private.order_quality_certifications','INSERT') ok")).rows[0].ok,false);
 console.log("PASS",files.length,"migrations, legacy, inspection, independent approval, cross-tenant, sole-owner exception, stage skip, grant revocation, replay, material/reopen invalidation and concurrent release/reinspection.");
}
main().catch(e=>{console.error(e);process.exitCode=1;}).finally(()=>pool.end());
