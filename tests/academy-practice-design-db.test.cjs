const test=require("node:test"),assert=require("node:assert/strict"),{randomUUID}=require("node:crypto"),{Pool}=require("pg"),fs=require("node:fs"),path=require("node:path"),ts=require("typescript"),sharp=require("sharp");
const db=process.env.DESIGN_PLANNER_TEST_DB;
test("isolated Academy practice: mentor publication, learner copy/submission, scoped review, no live orders or customers",{skip:!db},async()=>{
 const url=new URL(db);assert.equal(url.hostname,"127.0.0.1");assert.equal(url.pathname,"/rtw_showcase_fixture");
 const pool=new Pool({connectionString:db});let actor;
 const root=path.resolve(__dirname,".."),files=new Map();
 const load=file=>{
  if(files.has(file))return files.get(file);
  const mod={exports:{}};files.set(file,mod.exports);
  const js=ts.transpileModule(fs.readFileSync(file,"utf8"),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,esModuleInterop:true}}).outputText;
  new Function("require","module","exports",js)(name=>{
   if(name==="server-only")return {};
   if(name==="@/lib/db/session")return {getTenant:async()=>actor};
   if(name==="@/lib/db/pool"||name==="./pool")return {getPool:()=>pool};
   if(name.startsWith("@/"))return load(path.join(root,"src",name.slice(2)+".ts"));
   if(name.startsWith("."))return load(path.resolve(path.dirname(file),name+".ts"));
   return require(name);
  },mod,mod.exports);
  return mod.exports;
 };
 async function newShop(){return (await pool.query("insert into public.shops(name,slug,academy_enabled,trial_ends_at) values('Practice test',$1,true,now()+interval '30 days') returning id",[randomUUID()])).rows[0].id;}
 async function person(shop,role,mentor=null){
   const id=randomUUID(),email=id+"@example.invalid";await pool.query("insert into auth.users(id,email) values($1,$2)",[id,email]);
   await pool.query("insert into public.profiles(id,shop_id,role,full_name,email,mentor_id) values($1,$2,$3,'Fixture',$4,$5)",[id,shop,role,email,mentor]);
   return {userId:id,shopId:shop,role,email};
 }
 try{
  const {migrate}=await import("../scripts/migrate.mjs");await migrate(db,()=>{});
  const {blankDocument,blankPlanning,outlineFactory}=load(path.join(root,"src/lib/design-planner.ts"));
  const route=load(path.join(root,"src/app/api/academy/practice-designs/route.ts"));
  const origin="https://www.sewsiness.com",endpoint=origin+"/api/academy/practice-designs";
  const shop=await newShop(),otherShop=await newShop();
  const trainer=await person(shop,"trainer"),unrelated=await person(shop,"trainer"),outside=await person(otherShop,"trainer");
  const trainee=await person(shop,"trainee",trainer.userId),otherTrainee=await person(shop,"trainee",unrelated.userId),foreignTrainee=await person(otherShop,"trainee",outside.userId),staff=await person(shop,"staff"),owner=await person(shop,"madam");
  const before=(await pool.query("select (select count(*) from public.orders) as orders,(select count(*) from public.customers) as customers,(select count(*) from public.studio_design_plans) as production")).rows[0];
  async function invoke(who,method,body,query="",requestOrigin=origin){
   actor=who;return route[method](new Request(endpoint+query,{method,headers:{"Content-Type":"application/json",origin:requestOrigin},...(body?{body:JSON.stringify(body)}:{})}));
  }
  async function expect(who,method,body,query,status=200,requestOrigin=origin){
   const response=await invoke(who,method,body,query,requestOrigin);assert.equal(response.status,status,await response.clone().text());return response.json();
  }
  const jpeg="data:image/jpeg;base64,"+(await sharp({create:{width:40,height:40,channels:3,background:"#800020"}}).jpeg().toBuffer()).toString("base64");
  const document={...blankDocument(),title:"Sample pattern exercise",fabric:jpeg,front:[outlineFactory("wrap","#800020",true)],measurements:{unit:"in",bodyCm:{bust:91.4,waist:71.1},finishedCm:{length:108.5}}};
  const payload={studioId:shop,id:randomUUID(),revision:null,linkedOrderId:null,document};
  for(const denied of [null,owner,staff])await expect(denied,"GET",null,"",403);
  await expect(trainer,"PUT",payload,"",403,"https://evil.example");
  await expect(trainer,"PUT",{...payload,linkedOrderId:randomUUID()},"",400);
  await expect(trainer,"PUT",{...payload,document:{...document,planning:{...blankPlanning(),customerId:randomUUID()}}},"",400);
  await expect(trainer,"PUT",{...payload,document:{...document,planning:blankPlanning()}},"",400);
  const exercise=(await expect(trainer,"PUT",payload,"")).design;
  assert.equal(exercise.kind,"exercise");assert.equal(exercise.state,"draft");
  await expect(trainee,"GET",null,"?id="+exercise.id,404);
  await expect(trainer,"PATCH",{id:exercise.id,revision:exercise.revision,action:"publish"},"");
  const published=(await expect(trainer,"GET",null,"?id="+exercise.id)).design;
  assert.equal(published.state,"published");assert.deepEqual(published.document.measurements,document.measurements);
  assert.equal((await expect(trainee,"GET",null,"?id="+exercise.id)).design.access,"exercise");
  const asset=await invoke(trainee,"GET",null,"?id="+exercise.id+"&asset=fabric");assert.equal(asset.status,200);assert.equal(asset.headers.get("cache-control"),"private,no-store");
  for(const person of [unrelated,otherTrainee,foreignTrainee,outside])await expect(person,"GET",null,"?id="+exercise.id,404);
  await expect(otherTrainee,"POST",{exerciseId:exercise.id},"",404);
  const copied=(await expect(trainee,"POST",{exerciseId:exercise.id},"")).design;
  assert.equal(copied.kind,"practice");assert.equal(copied.sourceExerciseId,exercise.id);
  assert.notEqual(copied.id,exercise.id);
  assert.deepEqual(copied.document.measurements,document.measurements);
  await expect(trainer,"GET",null,"?id="+copied.id,404);
  await expect(otherTrainee,"GET",null,"?id="+copied.id,404);
  const changed=(await expect(trainee,"PUT",{studioId:shop,id:copied.id,revision:copied.revision,linkedOrderId:null,document:{...copied.document,status:"approved",measurements:{...copied.document.measurements,finishedCm:{length:110}}}},"")).design;
  assert.equal(changed.document.status,"draft");
  assert.equal((await expect(trainer,"GET",null,"?id="+exercise.id)).design.document.measurements.finishedCm.length,108.5);
  await expect(trainee,"PATCH",{id:changed.id,revision:changed.revision,action:"reviewed",feedback:"self-approval"},"",400);
  await expect(trainee,"PATCH",{id:changed.id,revision:changed.revision,action:"submit"},"");
  const submitted=(await expect(trainer,"GET",null,"?id="+changed.id)).design;
  assert.equal(submitted.access,"submission");assert.equal(submitted.state,"submitted");
  assert.equal((await expect(trainer,"GET",null,"?filter=submission")).designs.some(d=>d.id===copied.id),true);
  await expect(unrelated,"PATCH",{id:submitted.id,revision:submitted.revision,action:"reviewed",feedback:"Not my trainee"},"",409);
  await expect(unrelated,"GET",null,"?id="+copied.id,404);
  await expect(trainee,"PUT",{studioId:shop,id:submitted.id,revision:submitted.revision,linkedOrderId:null,document},"",409);
  await expect(trainer,"PATCH",{id:submitted.id,revision:submitted.revision,action:"changes",feedback:"Review sleeve length."},"");
  const corrections=(await expect(trainee,"GET",null,"?id="+submitted.id)).design;
  assert.equal(corrections.feedback,"Review sleeve length.");assert.equal(corrections.state,"changes");
  const fixed=(await expect(trainee,"PUT",{studioId:shop,id:corrections.id,revision:corrections.revision,linkedOrderId:null,document:{...corrections.document,measurements:{...corrections.document.measurements,finishedCm:{length:110,sleeve:24}}}},"")).design;
  await expect(trainee,"PATCH",{id:fixed.id,revision:fixed.revision,action:"submit"},"");
  const reviewedCandidate=(await expect(trainer,"GET",null,"?id="+fixed.id)).design;
  await expect(trainer,"PATCH",{id:reviewedCandidate.id,revision:reviewedCandidate.revision,action:"reviewed",feedback:"Well done."},"");
  assert.equal((await expect(trainee,"GET",null,"?id="+fixed.id)).design.state,"reviewed");
  // A mentor change cuts off the former trainer immediately.
  await pool.query("update public.profiles set mentor_id=$2 where id=$1",[trainee.userId,unrelated.userId]);
  await expect(trainer,"GET",null,"?id="+fixed.id,404);
  await expect(trainee,"GET",null,"?id="+exercise.id,404);
  await pool.query("update public.shops set academy_enabled=false where id=$1",[shop]);
  await expect(trainee,"GET",null,"",403);
  assert.equal((await pool.query("select has_table_privilege('authenticated','private.academy_practice_designs','SELECT') as access")).rows[0].access,false);
  assert.deepEqual((await pool.query("select (select count(*) from public.orders) as orders,(select count(*) from public.customers) as customers,(select count(*) from public.studio_design_plans) as production")).rows[0],before);
 }finally{await pool.end();}
});
