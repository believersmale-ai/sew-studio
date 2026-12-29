// Integration test against a fresh embedded PostgreSQL instance, never DATABASE_URL.
// Run: PGLITE_MODULE=/absolute/path/to/node_modules/@electric-sql/pglite node tests/academy-curriculum-db.cjs
const assert=require("node:assert/strict");
const fs=require("node:fs");
const path=require("node:path");
const {randomUUID}=require("node:crypto");
const ts=require("typescript");
const root=path.resolve(__dirname,"..");
async function openDb(){
  if(process.env.ACADEMY_CURRICULUM_TEST_DB){
    const url=new URL(process.env.ACADEMY_CURRICULUM_TEST_DB);
    assert.ok(["127.0.0.1","localhost"].includes(url.hostname)&&url.pathname==="/academy_curriculum_test","Refusing non-test database");
    const {Client}=require("pg");
    const c=new Client({connectionString:url.toString()});await c.connect();
    return {exec:sql=>c.query(sql),query:(sql,params)=>c.query(sql,params),close:()=>c.end()};
  }
  const pglite=process.env.PGLITE_MODULE||"@electric-sql/pglite";
  const {PGlite}=require(pglite);
  const {pgcrypto}=require(pglite.startsWith("/")?path.join(pglite,"dist/contrib/pgcrypto.cjs"):pglite+"/contrib/pgcrypto");
  return PGlite.create({extensions:{pgcrypto}});
}
(async()=>{
  const db=await openDb();
  let n=0;
  try{
    await db.exec("create schema private; revoke all on schema private from public;");
    const dir=path.join(root,"db/migrations");
    const migrations=fs.readdirSync(dir).filter(f=>f.endsWith(".sql")).sort();
    for(const f of migrations.filter(f=>f<"20270131_academy_wide_curriculum.sql"))await db.exec(fs.readFileSync(path.join(dir,f),"utf8"));
    const shopA=randomUUID(),shopB=randomUUID(),shopC=randomUUID(),adminId=randomUUID(),trainerA=randomUUID(),trainerB=randomUUID(),traineeA=randomUUID(),traineeB=randomUUID(),staffB=randomUUID(),existing=randomUUID();
    const q=async(sql,params=[])=>{const r=await db.query(sql,params);return {...r,rowCount:r.rowCount??(r.rows.length||r.affectedRows||0)};};
    for(const [id,name] of [[shopA,"Studio A"],[shopB,"Studio B"]])await q("insert into public.shops(id,name,slug) values($1,$2,$3)",[id,name,id]);
    await q("update public.shops set plan='enterprise' where id in ($1,$2)",[shopA,shopB]);
    await q("insert into auth.users(id,email) values($1,$2)",[adminId,"admin@fixture.test"]);
    await q("insert into public.system_admins(id,email,full_name) values($1,$2,'Academy admin')",[adminId,"admin@fixture.test"]);
    for(const [id,shop,role,mentor] of [[trainerA,shopA,"trainer",null],[trainerB,shopB,"trainer",null],[traineeA,shopA,"trainee",trainerA],[traineeB,shopB,"trainee",trainerB],[staffB,shopB,"staff",null]]){
      await q("insert into auth.users(id,email) values($1,$2)",[id,id+"@fixture.test"]);
      await q("insert into public.profiles(id,shop_id,role,full_name,email,mentor_id) values($1,$2,$3,$4,$5,$6)",[id,shop,role,role+" "+id.slice(0,4),id+"@fixture.test",mentor]);
    }
    await q("insert into public.training_programs(id,shop_id,name,level,duration_weeks) values($1,$2,'Existing studio programme','Foundation',4)",[existing,shopA]);
    await db.exec(fs.readFileSync(path.join(dir,"20270131_academy_wide_curriculum.sql"),"utf8"));
    const globalId=randomUUID(),targets=[];
    await q("insert into public.training_programs(id,shop_id,name,level,duration_weeks) values($1,null,'Legacy sewing programme','Foundation',4)",[globalId]);
    await q("insert into public.competency_units(shop_id,program_id,title,learning_outcomes,assessment_criteria) values(null,$1,'Work tools','Identify tools','Demonstrate')",[globalId]);
    for(const title of ["START","RUN","RUN","GROW"]){
      const id=randomUUID();targets.push(id);await q("insert into public.training_programs(id,shop_id,name,level,duration_weeks) values($1,null,$2,'Foundation',4)",[id,title]);
    }
    const localStart=randomUUID();await q("insert into public.training_programs(id,shop_id,name,level,duration_weeks) values($1,$2,'START','Foundation',4)",[localStart,shopB]);
    await q("update public.profiles set program_id=$1 where id=$2",[targets[0],traineeA]);
    for(const [i,title] of ["GROW","GROW Tools","RUN","RUN Tools","START","START Tools","Other course"].entries())
      await q("insert into public.academy_courses(slug,title,sort_order,published) values($1,$2,$3,true)",[title.toLowerCase().replaceAll(" ","-"),title,i]);
    for(const f of migrations.filter(f=>f>"20270131_academy_wide_curriculum.sql"&&f<"20270301_apprenticeship_academy_isolation.sql"))await db.exec(fs.readFileSync(path.join(dir,f),"utf8"));
    assert.equal((await q("select count(*)::int n from public.training_programs where withdrawn_at is not null")).rows[0].n,4);
    assert.equal((await q("select withdrawn_at from public.training_programs where id=$1",[localStart])).rows[0].withdrawn_at,null);
    assert.equal((await q("select program_id from public.profiles where id=$1",[traineeA])).rows[0].program_id,targets[0]);
    await assert.rejects(()=>q("update public.profiles set program_id=$1 where id=$2",[targets[0],traineeB]),/withdrawn or unavailable/);
    assert.deepEqual((await q("select title from public.academy_courses order by sort_order")).rows.map(r=>r.title),["START","START Tools","RUN","RUN Tools","GROW","GROW Tools","Other course"]);
    console.log("PASS all "+migrations.length+" database migrations on fresh embedded PostgreSQL with pre-existing studio programme");
    n++;
    const adapter={query:q,connect:async()=>({query:q,release(){}})};
    let admin={adminId,isSuper:false,areas:["academy"]},tenant=null;
    const modules=new Map();
    // Compile actual route code and inject only session identity and the isolated
    // PostgreSQL connection. All database statements and authorization branches
    // are the production route code, not a reimplementation.
    function load(rel){
      const file=path.join(root,"src",rel.endsWith(".ts")?rel:rel+".ts");
      if(modules.has(file))return modules.get(file).exports;
      const mod={exports:{}};modules.set(file,mod);
      const output=ts.transpileModule(fs.readFileSync(file,"utf8"),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,esModuleInterop:true}}).outputText;
      const req=(name)=>{
        if(name==="@/lib/db/session")return {getSystemAdminSession:async()=>admin,getTenant:async()=>tenant};
        if(name==="@/lib/db/pool"||name==="./pool")return {getPool:()=>adapter};
        if(name==="@/lib/academy/auth")return {getLearner:async()=>null,getVerifiedEmailLearner:async()=>null};
        if(name.startsWith("@/"))return load(name.slice(2));
        if(name.startsWith("."))return load(path.relative(path.join(root,"src"),path.resolve(path.dirname(file),name)));
        return require(name);
      };
      new Function("require","module","exports",output)(req,mod,mod.exports);return mod.exports;
    }
    const route=load("app/api/admin/academy/curriculum/route");
    const request=(method,body)=>new Request("https://fixture.test/api",{method,headers:{"content-type":"application/json","sec-fetch-site":"same-origin"},body:JSON.stringify(body)});
    async function expect(name,fn){await fn();n++;console.log("PASS",name);}
    const blank={scope:"academy",shopId:null,name:"START",level:"",weeks:null,description:"",units:[]};
    const full={...blank,level:"Foundation",weeks:4,units:[{title:"Work tools",outcomes:"Identify tools",criteria:"Demonstrate"}]};
    let draft;
    await expect("only Academy administrator can read, create or publish drafts",async()=>{
      const saved=admin;admin=null;
      assert.equal((await route.GET()).status,403);
      assert.equal((await route.POST(request("POST",blank))).status,403);
      admin={...saved,areas:["academy_coordinator"]};
      assert.equal((await route.PATCH(request("PATCH",{action:"publish"}))).status,403);
      admin=saved;
    });
    await expect("create without studio; incomplete draft remains private",async()=>{
      const r=await route.POST(request("POST",blank));assert.equal(r.status,201);draft=await r.json();
      assert.equal(draft.status,"draft");assert.equal((await q("select id from public.training_programs where id=$1",[draft.id])).rowCount,0);
      const data=await (await route.GET()).json();assert.equal(data.drafts[0].id,draft.id);
      assert.ok(data.programmes.some(p=>p.id===existing));
      assert.equal((await route.PATCH(request("PATCH",{id:draft.id,revision:1,action:"publish",confirm:true}))).status,400);
    });
    await expect("revision-safe edit, explicit publication as a non-enrollable suggested template",async()=>{
      let r=await route.PATCH(request("PATCH",{...full,id:draft.id,revision:1,action:"save"}));assert.equal(r.status,200);draft=await r.json();assert.equal(draft.revision,2);
      assert.equal((await route.PATCH(request("PATCH",{...full,id:draft.id,revision:1,action:"save"}))).status,409);
      assert.equal((await route.PATCH(request("PATCH",{id:draft.id,revision:2,action:"publish"}))).status,400);
      r=await route.PATCH(request("PATCH",{id:draft.id,revision:2,action:"publish",confirm:true}));assert.equal(r.status,200);
      assert.equal((await route.PATCH(request("PATCH",{id:draft.id,revision:2,action:"publish",confirm:true}))).status,409);
      const data=await (await route.GET()).json();assert.equal(data.drafts.length,0);const p=data.templates.find(p=>p.id===draft.id);assert.equal(p.shop_id,null);assert.equal(p.units.length,1);
      assert.equal((await q("select count(*)::int as n from public.training_programs where id=$1",[draft.id])).rows[0].n,0);
    });

    await expect("studio-specific draft and publication preserve original tenant scope",async()=>{
      const r=await route.POST(request("POST",{...full,scope:"studio",shopId:shopB,name:"Studio B programme"}));assert.equal(r.status,201);const d=await r.json();
      assert.equal((await route.PATCH(request("PATCH",{id:d.id,revision:d.revision,action:"publish",confirm:true}))).status,200);
      assert.equal((await q("select shop_id from public.training_programs where id=$1",[d.id])).rows[0].shop_id,shopB);
      assert.equal((await q("select shop_id from public.training_programs where id=$1",[existing])).rows[0].shop_id,shopA);
    });
    await q("insert into public.shops(id,name,slug) values($1,'New studio',$2)",[shopC,shopC]);
    const newUser=randomUUID();
    await q("insert into auth.users(id,email) values($1,$2)",[newUser,"new@fixture.test"]);
    await q("insert into public.profiles(id,shop_id,role,full_name,email) values($1,$2,'staff','New staff',$3)",[newUser,shopC,"new@fixture.test"]);
    await q("update public.profiles set program_id=$1 where id in ($2,$3)",[globalId,traineeA,traineeB]);
    await db.exec(fs.readFileSync(path.join(dir,"20270301_apprenticeship_academy_isolation.sql"),"utf8"));
    await db.exec(fs.readFileSync(path.join(dir,"20270302_academy_completion_integrity.sql"),"utf8"));
    const {QueryBuilder}=load("lib/db/query");
    const makeTenant=(userId,shopId,role)=>({userId,shopId,role,db:{
      from(table){return new QueryBuilder({async run(sql,params){
        await db.exec("begin; set local role authenticated;");
        try{await q("select set_config('app.user_id',$1,true)",[userId]);const result=await q(sql,params);await db.exec("commit");return result.rows;}catch(e){await db.exec("rollback");throw e;}
      }},table);}
    }});
    const programRoute=load("app/api/training-programs/route"), detailRoute=load("app/api/training-programs/[id]/route");
    await expect("suggested templates copy to a single studio, edit with revision and deny other studios/staff",async()=>{
      const templates=load("app/api/academy/curriculum-templates/route");
      tenant=makeTenant(trainerA,shopA,"trainer");
      const response=await templates.GET();assert.equal(response.status,200);const source=(await response.json()).find(t=>t.id===draft.id);assert.ok(source);
      const input={templateId:source.id,name:"Our sewing curriculum",level:source.level,weeks:source.durationWeeks,description:source.description,units:source.units,shopId:shopB};
      const created=await templates.POST(request("POST",input));assert.equal(created.status,201,await created.clone().text());
      const {id}=await created.json();
      const row=(await q("select * from public.training_programs where id=$1",[id])).rows[0];assert.equal(row.shop_id,shopA);assert.equal(row.origin_template_id,source.id);
      const unitIds=(await q("select id from public.competency_units where program_id=$1 order by order_index,id",[id])).rows.map(u=>u.id);
      const edit={...input,id,revision:1,unitIds,name:"Our revised sewing curriculum"};
      tenant=makeTenant(trainerB,shopB,"trainer");assert.equal((await templates.PATCH(request("PATCH",edit))).status,404);
      tenant=makeTenant(staffB,shopB,"staff");assert.equal((await templates.POST(request("POST",input))).status,403);
      tenant=makeTenant(trainerA,shopA,"trainer");const edited=await templates.PATCH(request("PATCH",edit));assert.equal(edited.status,200,await edited.clone().text());
      assert.equal((await templates.PATCH(request("PATCH",edit))).status,409);
      assert.equal((await q("select name from private.academy_curriculum_templates where id=$1",[source.id])).rows[0].name,source.name);
      const after=(await q("select id from public.competency_units where program_id=$1",[id])).rows.map(u=>u.id);assert.deepEqual(after,unitIds);
      assert.equal((await route.PATCH(request("PATCH",{id:source.id,target:"template",action:"withdraw",confirm:true}))).status,200);
      assert.equal((await templates.POST(request("POST",input))).status,409);
      assert.equal((await q("select name from public.training_programs where id=$1",[id])).rows[0].name,edit.name);
      assert.equal((await route.PATCH(request("PATCH",{id:source.id,target:"template",action:"restore",confirm:true}))).status,200);
    });
    await expect("admin saves course order atomically and rejects stale changes",async()=>{
      const courses=load("app/api/admin/academy/courses/route");
      const original=(await (await courses.GET()).json()).map(c=>c.id);const reversed=[...original].reverse();
      assert.equal((await courses.PATCH(request("PATCH",{orderedIds:reversed,expectedIds:original}))).status,200);
      assert.deepEqual((await (await courses.GET()).json()).map(c=>c.id),reversed);
      assert.equal((await courses.PATCH(request("PATCH",{orderedIds:original,expectedIds:original}))).status,409);
      assert.equal((await courses.PATCH(request("PATCH",{orderedIds:original,expectedIds:reversed}))).status,200);
    });
    await expect("operational programme API lists shared programme for eligible studios; tenant details isolated",async()=>{
      for(const t of [makeTenant(trainerA,shopA,"trainer"),makeTenant(trainerB,shopB,"trainer")]){
        tenant=t;let r=await programRoute.GET();assert.equal(r.status,200,await r.clone().text());const rows=await r.json();assert.equal(rows.filter(p=>p.id===globalId).length,1);assert.equal(rows.some(p=>p.id===existing),t.shopId===shopA);
        r=await detailRoute.GET(new Request("https://fixture.test/api"),{params:Promise.resolve({id:globalId})});assert.equal(r.status,200);const d=await r.json();assert.equal(d.scope,"academy");assert.equal(d.units.length,1);assert.deepEqual(d.trainees.map(t=>t.id),t.shopId===shopA?[traineeA]:t.shopId===shopB?[traineeB]:[]);
        assert.equal((await programRoute.POST(request("POST",{name:"Custom apprenticeship",level:"Beginner",durationWeeks:12,description:"Synthetic",shopId:shopC}))).status,201);
      }
    });
    await expect("custom studio programme requires competency units before new enrolment",async()=>{
      tenant=makeTenant(trainerA,shopA,"trainer");
      const res=await programRoute.POST(request("POST",{name:"Independent programme",level:"Foundation",durationWeeks:4,description:"Synthetic"}));
      assert.equal(res.status,201);const created=await res.json();
      const testTrainee=randomUUID();await q("insert into auth.users(id,email) values($1,$2)",[testTrainee,testTrainee+"@fixture.test"]);
      await q("insert into public.profiles(id,shop_id,role,full_name,email) values($1,$2,'trainee','Example apprentice',$3)",[testTrainee,shopA,testTrainee+"@fixture.test"]);
      await assert.rejects(()=>q("update public.profiles set program_id=$1 where id=$2",[created.id,testTrainee]), /Choose an available studio apprenticeship/);
      const unitRoute=load("app/api/training-programs/[id]/units/route");
      assert.equal((await unitRoute.POST(request("POST",{title:"Workshop safety",learningOutcomes:"Safe setup",assessmentCriteria:"Demo"}),{params:Promise.resolve({id:created.id})})).status,201);
      await q("update public.profiles set program_id=$1 where id=$2",[created.id,testTrainee]);
      assert.equal((await unitRoute.POST(request("POST",{title:"Another unit",learningOutcomes:"Outcome",assessmentCriteria:"Demo"}),{params:Promise.resolve({id:created.id})})).status,409);
    });
    await expect("new assignments cannot select official Academy rows; existing cohorts remain scoped",async()=>{
      await assert.rejects(()=>q("update public.profiles set program_id=$1 where id=$2",[globalId,staffB]), /Choose an available studio apprenticeship/);
      tenant=makeTenant(traineeA,shopA,"trainee");
      const rows=await (await programRoute.GET()).json();assert.deepEqual(rows.map(p=>p.id),[globalId]);
      const detail=await (await detailRoute.GET(new Request("https://fixture.test/api"),{params:Promise.resolve({id:globalId})})).json();
      assert.deepEqual(detail.trainees.map(t=>t.id),[traineeA]);
      assert.equal((await detailRoute.GET(new Request("https://fixture.test/api"),{params:Promise.resolve({id:existing})})).status,404);
      tenant=makeTenant(staffB,shopB,"staff");assert.deepEqual(await (await programRoute.GET()).json(),[]);
      tenant=makeTenant(trainerA,shopA,"trainer");const unknown=randomUUID();
      await q("insert into public.training_programs(id,shop_id,name,level,duration_weeks) values($1,null,'Unassigned Academy programme','Foundation',4)",[unknown]);
      assert.ok(!(await (await programRoute.GET()).json()).some(p=>p.id===unknown));
      assert.equal((await detailRoute.GET(new Request("https://fixture.test/api"),{params:Promise.resolve({id:unknown})})).status,404);
    });
    await expect("non-Academy studios can browse published outlines only",async()=>{
      const outlines=load("app/api/academy/curriculum-outlines/route");
      tenant=null;assert.equal((await outlines.GET()).status,401);
      tenant=makeTenant(newUser,shopC,"staff");
      assert.equal((await programRoute.GET()).status,403);
      assert.equal((await detailRoute.GET(new Request("https://fixture.test/api"),{params:Promise.resolve({id:globalId})})).status,403);
      const response=await outlines.GET();assert.equal(response.status,200);
      const data=await response.json();const row=data.find(p=>p.id===globalId);assert.equal(row,undefined);assert.ok(data.some(p=>p.kind==="template"));assert.ok(!data.some(p=>targets.includes(p.id)));
      assert.ok(data.every(p=>p.kind==="template" && !("trainees" in p) && p.units.every(u=>!("assessmentCriteria" in u))));
      await q("update public.shops set academy_enabled=false where id=$1",[shopB]);
      tenant=makeTenant(trainerB,shopB,"trainer");
      assert.equal((await programRoute.GET()).status,403);
      assert.equal((await load("app/api/academy/apprentice-assessments/route").GET()).status,403);
      assert.equal((await outlines.GET()).status,200);
      await q("update public.shops set academy_enabled=true where id=$1",[shopB]);
    });
    await expect("RLS denies anonymous shared content, studio writes and private draft reads",async()=>{
      await db.exec("begin; set local role anon;");
      try{await assert.rejects(()=>q("select * from public.training_programs"));}finally{await db.exec("rollback");}
      await db.exec("begin; set local role authenticated;");
      try{await q("select set_config('app.user_id',$1,true)",[trainerA]);await assert.rejects(()=>q("select * from private.academy_curriculum_drafts"));}finally{await db.exec("rollback");}
      await db.exec("begin; set local role authenticated;");
      try{await q("select set_config('app.user_id',$1,true)",[trainerA]);await assert.rejects(()=>q("update public.training_programs set name='tamper' where id=$1",[globalId]));}finally{await db.exec("rollback");}
      await assert.rejects(()=>q("insert into public.competency_units(shop_id,program_id,title,learning_outcomes,assessment_criteria) values($1,$2,'Bad','','')",[shopA,globalId]));
    });
    await expect("trainer recommendations preserve their own studio",async()=>{
      tenant=makeTenant(trainerB,shopB,"trainer");
      const r=await load("app/api/training-programs/recommendations/route").POST(request("POST",{programId:globalId,recommendation:"Add more example materials"}));assert.equal(r.status,200);assert.equal((await q("select shop_id from private.curriculum_recommendations where program_id=$1",[globalId])).rows[0].shop_id,shopB);
      assert.equal((await load("app/api/training-programs/recommendations/route").POST(request("POST",{programId:existing,recommendation:"Add more example materials"}))).status,404);
    });
    await expect("global materials remain audience- and enrolment-restricted",async()=>{
      for(const audience of ["trainer","training"])await q("insert into private.academy_materials(program_id,title,mime,bytes,audience) values($1,$2,'application/pdf',decode('25504446','hex'),$2)",[globalId,audience]);
      const m=load("app/api/academy/materials/route");
      tenant=makeTenant(traineeB,shopB,"trainee");let r=await m.GET(new Request("https://fixture.test/api?scope=apprentice"));assert.equal(r.status,200);assert.deepEqual((await r.json()).map(x=>x.audience),["training"]);
      tenant=makeTenant(trainerB,shopB,"trainer");r=await m.GET(new Request("https://fixture.test/api?scope=studio"));assert.equal(r.status,200);assert.equal((await r.json()).length,2);
      tenant=makeTenant(staffB,shopB,"staff");assert.equal((await m.GET(new Request("https://fixture.test/api?scope=studio"))).status,403);
    });
    await expect("global assessment submissions and grades remain scoped to the trainee and their mentor",async()=>{
      assert.equal((await load("app/api/admin/academy/assessments/route").POST(request("POST",{programId:globalId,title:"Tools",instructions:"Demonstrate",rubric:"Correct",maxScore:10}))).status,200);
      const assessment=(await q("select id from private.academy_assessments where program_id=$1",[globalId])).rows[0].id;
      const a=load("app/api/academy/apprentice-assessments/route");
      tenant=makeTenant(traineeB,shopB,"trainee");assert.equal((await a.POST(request("POST",{id:assessment,submission:"Completed"}))).status,200);
      tenant=makeTenant(trainerA,shopA,"trainer");assert.deepEqual((await (await a.GET()).json()).map(x=>x.trainee_id),[traineeA]);
      assert.equal((await a.POST(request("POST",{id:assessment,traineeId:traineeB,score:9,feedback:"Good"}))).status,409);
      tenant=makeTenant(trainerB,shopB,"trainer");assert.equal((await a.POST(request("POST",{id:assessment,traineeId:traineeB,score:9,feedback:"Good"}))).status,200);
    });
    await expect("shared programme certification uses existing eligibility and preserves individual certificate access",async()=>{
      const base="app/api/admin/academy/certification/";
      const policy=load(base+"policies/route");
      assert.equal((await policy.POST(request("POST",{programId:globalId,passingPercent:70,enabled:true}))).status,200);
      const completion=load(base+"completion/route");
      assert.equal((await completion.POST(request("POST",{programId:globalId,traineeId:traineeB,completed:true,practicalVerified:true,note:"Verified"}))).status,200);
      const candidates=await (await load(base+"candidates/route").GET()).json();
      assert.equal(candidates.filter(c=>c.program_id===globalId).length,2);
      const issue=load(base+"issue/route");
      assert.equal((await issue.POST(request("POST",{programId:globalId,traineeId:traineeA,confirm:true}))).status,409);
      const r=await issue.POST(request("POST",{programId:globalId,traineeId:traineeB,confirm:true}));
      assert.equal(r.status,201,await r.clone().text());const cert=await r.json();
      tenant=makeTenant(traineeA,shopA,"trainee");
      assert.equal((await (await load("app/api/academy/certificates/route").GET()).json()).length,0);
      assert.equal((await load("app/api/academy/certificates/download/route").GET(new Request("https://fixture.test/api?id="+cert.id))).status,404);
      tenant=makeTenant(traineeB,shopB,"trainee");
      assert.equal((await (await load("app/api/academy/certificates/route").GET()).json()).length,1);
      const pdf=await load("app/api/academy/certificates/download/route").GET(new Request("https://fixture.test/api?id="+cert.id));
      assert.equal(pdf.status,200);assert.equal(pdf.headers.get("Content-Type"),"application/pdf");
      const analytics=await (await load(base+"analytics/route").GET(new Request("https://fixture.test/api"))).json();
      assert.equal(analytics.find(x=>x.id===globalId).enrolled,2);
    });
    await expect("withdraw published curriculum hides from outlines, retains existing cohort and prevents new enrolments",async()=>{
      assert.equal((await route.PATCH(request("PATCH",{id:globalId,target:"programme",action:"withdraw",confirm:true}))).status,200);
      tenant=makeTenant(trainerA,shopA,"trainer");const list=await (await programRoute.GET()).json();assert.ok(list.some(p=>p.id===globalId&&p.withdrawnAt));
      assert.equal((await detailRoute.GET(new Request("https://fixture.test/api"),{params:Promise.resolve({id:globalId})})).status,200);
      await assert.rejects(()=>q("update public.profiles set program_id=$1 where id=$2",[globalId,staffB]),/Choose an available studio apprenticeship/);
      const outlines=await (await load("app/api/academy/curriculum-outlines/route").GET()).json();assert.ok(!outlines.some(p=>p.id===globalId));
      assert.equal((await route.PATCH(request("PATCH",{id:globalId,target:"programme",action:"restore",confirm:true}))).status,200);
    });
    console.log(n+" integration groups passed");
  }finally{await db.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});

