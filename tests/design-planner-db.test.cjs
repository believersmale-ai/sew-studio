// Disposable local database only. Validates actual PostgreSQL RLS policy.
const test=require("node:test"),assert=require("node:assert/strict"),{randomUUID}=require("node:crypto"),{Pool}=require("pg");
const fs=require("node:fs"),ts=require("typescript"),sharp=require("sharp");
function load(path,deps={}){const js=ts.transpileModule(fs.readFileSync(path,"utf8"),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,esModuleInterop:true}}).outputText;const mod={exports:{}};new Function("require","module","exports",js)(n=>Object.hasOwn(deps,n)?deps[n]:require(n),mod,mod.exports);return mod.exports;}
const db=process.env.DESIGN_PLANNER_TEST_DB;
test("design drafts are owner and active-studio isolated, with no orders created",{skip:!db},async()=>{
 const url=new URL(db);assert.equal(url.hostname,"127.0.0.1");assert.equal(url.pathname,"/rtw_showcase_fixture");
 const pool=new Pool({connectionString:db});
 async function fixture(role="madam"){const shop=randomUUID(),owner=randomUUID(),email=owner+"@example.invalid";
  await pool.query("insert into auth.users(id,email) values($1,$2)",[owner,email]);
  await pool.query("insert into public.shops(id,name,slug) values($1::uuid,'Fixture',($1::uuid)::text)",[shop]);
  await pool.query("insert into public.profiles(id,shop_id,role,full_name,email) values($1,$2,$3,'Fixture',$4)",[owner,shop,role,email]);return{shop,owner};}
 function as({shop,owner},active=shop){return async(sql,args)=>{const c=await pool.connect();try{await c.query("begin; set local role authenticated");await c.query("select set_config('app.user_id',$1,true),set_config('app.active_shop_id',$2,true)",[owner,active]);const r=await c.query(sql,args);await c.query("commit");return r.rows;}catch(e){await c.query("rollback");throw e;}finally{c.release();}};}
 try{
  const prior=(await pool.query("select count(*)::int as n from public.orders")).rows[0].n;
  const a=await fixture(),b=await fixture(),staff=await fixture("staff"),id=randomUUID();
  const insert="insert into public.studio_design_plans(shop_id,owner_id,id,document) values($1,$2,$3,$4::jsonb) returning revision";
  const values=[a.shop,a.owner,id,JSON.stringify({title:"Fixture sketch"})];
  const [saved]=await as(a)(insert,values);
  const read="select id,revision from public.studio_design_plans where id=$1";
  assert.equal((await as(a)(read,[id])).length,1);
  assert.equal((await as(b)(read,[id])).length,0);
  assert.equal((await as(staff)(read,[id])).length,0);
  assert.equal((await as(a,b.shop)(read,[id])).length,0);
  await assert.rejects(as(b)(insert,[a.shop,a.owner,randomUUID(),values[3]]),{code:"42501"});
  await assert.rejects(as(staff)(insert,[staff.shop,staff.owner,randomUUID(),values[3]]),{code:"42501"});
  const update="update public.studio_design_plans set document=$2::jsonb,revision=gen_random_uuid() where id=$1 and revision=$3 returning revision";
  const changed=await as(a)(update,[id,JSON.stringify({title:"New draft"}),saved.revision]);assert.equal(changed.length,1);
  assert.equal((await as(a)(update,[id,values[3],saved.revision])).length,0);
  // Exercise the real API SQL through authenticated database transactions.
  const measurements=load("src/lib/design-measurements.ts",{"./measurements":load("src/lib/measurements.ts")}),domain=load("src/lib/design-planner.ts",{"./design-measurements":measurements}),logic=load("src/lib/design-planner.server.ts",{"server-only":{},"./design-planner":domain});
  const api=load("src/app/api/design-plans/route.ts",{"@/lib/role-access.guard":{requireAccess:async()=>({ctx:{role:"madam",shopId:a.shop,userId:a.owner,db:{run:as(a)}}})},
   "@/lib/invitation-origin":{isInvitationOriginAllowed:()=>true},"@/lib/design-planner":domain,"@/lib/design-planner.server":logic,"@/lib/design-measurements":measurements,"@/lib/db/serializers":load("src/lib/db/serializers.ts")});
  const planId=randomUUID(),root="https://www.sewsiness.com/api/design-plans";
  const photo="data:image/jpeg;base64,"+(await sharp({create:{width:80,height:80,channels:3,background:"#800020"}}).jpeg().toBuffer()).toString("base64");
  const payload={studioId:a.shop,id:planId,revision:null,linkedOrderId:null,document:{...domain.blankDocument(),title:"API fixture",fabric:photo,front:[domain.outlineFactory("wrap","#800020",true)]}};
  const put=body=>api.PUT(new Request(root,{method:"PUT",headers:{"content-type":"application/json"},body:JSON.stringify(body)}));
  let result=await put(payload);assert.equal(result.status,200);const first=(await result.json()).design;
  result=await api.GET(new Request(root+"?q=API%20fixture"));assert.equal(result.status,200);const gallery=await result.json();assert.equal(gallery.designs.length,1);assert.equal(gallery.designs[0].hasFabric,true);assert.equal(gallery.designs[0].document.fabric,undefined);
  result=await api.GET(new Request(root+"?id="+planId+"&asset=fabric"));assert.equal(result.status,200);assert.equal(result.headers.get("Content-Type"),"image/jpeg");
  const received=Buffer.from(await result.arrayBuffer());assert.equal(received.toString("base64"),first.document.fabric.split(",")[1]);
  result=await put({...payload,revision:first.revision,document:{...first.document,tint:"#e1c565",tintStrength:.35}});assert.equal(result.status,200);
  assert.equal((await result.json()).design.document.fabric,first.document.fabric,"saved pattern bytes stay unchanged when tint changes");
  assert.equal((await put({...payload,revision:first.revision})).status,409);
  // Latest confirmed set is copied read-only from a linked order; a newer
  // draft is ignored, and other studios are denied.
  const customer=randomUUID(),order=randomUUID(),otherCustomer=randomUUID(),otherOrder=randomUUID();
  await pool.query("insert into public.customers(id,shop_id,name) values($1,$2,'Fixture customer'),($3,$4,'Other fixture')",[customer,a.shop,otherCustomer,b.shop]);
  await pool.query("insert into public.orders(id,shop_id,customer_id,garment_design,order_date) values($1,$2,$3,'Sample',now()),($4,$5,$6,'Other',now())",[order,a.shop,customer,otherOrder,b.shop,otherCustomer]);
  await pool.query("insert into public.measurement_sets(shop_id,customer_id,unit,bust,waist,length,notes,status,date_taken) values($1,$2,'cm',91.4,71.1,110,'Private notes','Confirmed',now()-interval '1 day'),($1,$2,'cm',99,99,99,'Draft','Draft',now()),($3,$4,'cm',100,80,100,'Other','Confirmed',now())",[a.shop,customer,b.shop,otherCustomer]);
  await pool.query("insert into public.measurement_sets(shop_id,customer_id,unit,bust,waist,length,status,date_taken,set_name) values($1,$2,'in',34,27,41,'Confirmed',now()-interval '5 days','Original fitting')",[a.shop,customer]);
  const records=(await pool.query("select id,bust,waist,status from public.measurement_sets where customer_id=$1 order by date_taken,id",[customer])).rows;
  result=await api.GET(new Request(root+"?orderMeasurements="+order));assert.equal(result.status,200);assert.deepEqual((await result.json()).bodyCm,{bust:91.4,waist:71.1});
  assert.equal((await api.GET(new Request(root+"?orderMeasurements="+otherOrder))).status,404);
  const search=await api.GET(new Request(root+"?measurementCustomers=Fixture"));
  const candidates=(await search.json()).customers;assert.ok(candidates.some(c=>c.id===customer));assert.ok(!candidates.some(c=>c.id===otherCustomer));assert.deepEqual(Object.keys(candidates.find(c=>c.id===customer)).sort(),["id","name"]);
  const selected=await api.GET(new Request(root+"?measurementCustomer="+customer));const selections=(await selected.json()).sets;assert.equal(selections.length,2);const older=selections.find(s=>s.setName==="Original fitting");assert.ok(older);
  const original=await api.GET(new Request(root+"?measurementCustomer="+customer+"&measurementSet="+older.id));assert.equal(original.status,200);const copied=await original.json();assert.deepEqual(copied.bodyCm,{bust:86.4,waist:68.6});assert.deepEqual(copied.finishedCm,{length:104.1});
  const draftId=records.find(r=>r.status==="Draft").id;assert.equal((await api.GET(new Request(root+"?measurementCustomer="+customer+"&measurementSet="+draftId))).status,404);
  assert.equal((await api.GET(new Request(root+"?measurementCustomer="+otherCustomer))).status,404);
  assert.equal((await api.GET(new Request(root+"?measurementCustomer="+otherCustomer+"&measurementSet="+older.id))).status,404);
  assert.deepEqual((await pool.query("select id,bust,waist,status from public.measurement_sets where customer_id=$1 order by date_taken,id",[customer])).rows,records);
  // Legacy document saved before planning metadata still reopens, then receives
  // scoped planning metadata without changing existing illustration or order.
  const old=(await (await api.GET(new Request(root+"?id="+planId))).json()).design;
  assert.equal(old.document.planning,undefined);assert.equal(old.document.front[0].id,first.document.front[0].id);
  const planning={...domain.blankPlanning(),customerId:customer,audience:"menswear",occasion:"Ceremonial dress",silhouette:"Relaxed tailored",material:"Linen",frontDirection:"Centre placket",backDirection:"Clean yoke"};
  const invalid=await put({...payload,revision:old.revision,document:{...old.document,planning:{...planning,customerId:otherCustomer}}});assert.equal(invalid.status,400);
  const valid=await put({...payload,revision:old.revision,document:{...old.document,planning}});assert.equal(valid.status,200);
  const planned=(await valid.json()).design;assert.deepEqual(planned.document.planning,planning);
  assert.equal(planned.document.front[0].id,old.document.front[0].id);
  assert.equal((await put({...payload,revision:old.revision,document:{...old.document,planning}})).status,409);
  const reopened=await api.GET(new Request(root+"?id="+planId));assert.deepEqual((await reopened.json()).design.document.planning,planning);
  assert.equal((await as(b)("select document from public.studio_design_plans where id=$1",[planId])).length,0);
  assert.equal((await as(staff)("select document from public.studio_design_plans where id=$1",[planId])).length,0);
  assert.equal((await as(a,b.shop)("select document from public.studio_design_plans where id=$1",[planId])).length,0);
  // Removing the optional association keeps the design and existing drawing.
  const independent=await put({...payload,revision:planned.revision,document:{...planned.document,planning:{...planning,customerId:null}}});assert.equal(independent.status,200);assert.equal((await independent.json()).design.document.planning.customerId,null);
  await pool.query("delete from public.orders where id in ($1,$2)",[order,otherOrder]);
  await pool.query("delete from public.customers where id in ($1,$2)",[customer,otherCustomer]);
  await pool.query("update public.studio_memberships set status='removed',removed_at=now() where shop_id=$1 and user_id=$2",[a.shop,a.owner]);
  assert.equal((await as(a)(read,[id])).length,0);
  assert.equal((await pool.query("select count(*)::int as n from public.orders")).rows[0].n,prior);
 }finally{await pool.end();}
});
