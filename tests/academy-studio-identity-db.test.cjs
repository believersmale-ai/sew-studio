// Runs the actual migration, Academy identity resolver and learner write routes
// on a disposable PostgreSQL service. Never point this test at production.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { randomUUID, createHash } = require("node:crypto");
const ts = require("typescript");
const { Pool } = require("pg");

test("studio login safely owns its own Academy learning identity without OTP", async () => {
  const url = new URL(process.env.ACADEMY_IDENTITY_TEST_DB || "");
  assert.ok(["127.0.0.1","localhost"].includes(url.hostname) && url.pathname === "/academy_identity_test",
    "Refusing to use a non-local or non-test database");
  const pool = new Pool({connectionString:url.toString()});
  const root = path.resolve(__dirname,"../src");
  const modules = new Map();
  let tenant = null;
  const cookies = new Map(), emails = [];
  const sha = x => createHash("sha256").update(x).digest("hex");
  function load(rel) {
    const file = path.join(root, rel.endsWith(".ts") ? rel : rel+".ts");
    if(modules.has(file)) return modules.get(file).exports;
    const mod={exports:{}};modules.set(file,mod);
    const {outputText}=ts.transpileModule(fs.readFileSync(file,"utf8"), {compilerOptions:{
      module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,esModuleInterop:true
    }});
    const inject=name=>{
      if(name==="next/headers")return {cookies:async()=>({get:key=>cookies.has(key)?{value:cookies.get(key)}:undefined,set:(key,value)=>cookies.set(key,value),delete:key=>cookies.delete(key)})};
      if(name==="next/server")return {NextResponse:{json:Response.json.bind(Response)}};
      if(name==="@/lib/db/session")return {getTenant:async()=>tenant,getSystemAdminSession:async()=>null};
      if(name==="@/lib/db/pool")return {getPool:()=>pool};
      if(name==="@/lib/mailer")return {sendEmail:async m=>{emails.push(m)}};
      if(name==="@/lib/website-content.server")return {getAppBaseUrl:async()=>"https://fixture.test"};
      if(name==="@/lib/academy/studio-access")return {studioAcademyAccess:async()=>false};
      if(name.startsWith("@/"))return load(name.slice(2));
      if(name.startsWith("."))return load(path.relative(root,path.resolve(path.dirname(file),name)));
      return require(name);
    };
    new Function("require","module","exports",outputText)(inject,mod,mod.exports);
    return mod.exports;
  }
  try {
    await pool.query(`
      create schema auth;
      create table auth.users(id uuid primary key,email text);
      create table public.profiles(id uuid primary key references auth.users(id) on delete cascade,
        shop_id uuid not null, email text not null, full_name text not null,is_active boolean not null default true);
      create table public.system_menu_settings(menu_key text primary key,enabled boolean not null);
      create table public.system_role_access(role text,menu_key text,can_view boolean,can_edit boolean);
      create table public.system_public_trainings(id uuid primary key);
      create function public.set_updated_at() returns trigger language plpgsql as $$begin new.updated_at=now();return new;end;$$;
    `);
    const migration=name=>fs.readFileSync(path.join(__dirname,"../db/migrations",name),"utf8");
    await pool.query(migration("036_academy.sql"));
    const email="shared@example.test";
    const publicId=(await pool.query("insert into public.academy_learners(email,full_name) values($1,'Public learner') returning id",[email])).rows[0].id;
    const courseId=(await pool.query("insert into public.academy_courses(slug,title,published) values('start','START',true) returning id")).rows[0].id;
    const lessonId=(await pool.query("insert into public.academy_lessons(course_id,title,kind) values($1,'Lesson','reading') returning id",[courseId])).rows[0].id;
    await pool.query("insert into public.academy_progress(learner_id,lesson_id,position_seconds) values($1,$2,99)",[publicId,lessonId]);
    await pool.query(migration("20270201_studio_academy_identity.sql"));
    await pool.query(migration("20270302_academy_completion_integrity.sql"));
    const auth=load("lib/academy/auth");
    const identity=load("lib/academy/material-access");
    const enroll=load("app/api/academy/courses/[slug]/enroll/route");
    const progress=load("app/api/academy/lessons/[id]/progress/route");
    assert.equal(await auth.getLearner(),null);
    // A real public-code sign-in remains separate and its old progress survives.
    await auth.requestSignIn(email,"Ignored","/academy/learn/start");
    const code=emails[0].subject.match(/\d{6}/)[0];
    assert.equal(await auth.verifyCode(email,code),publicId);
    await auth.startSession(publicId);
    assert.equal((await auth.getLearner()).id,publicId);
    const publicCookie=cookies.get(auth.LEARNER_COOKIE);
    assert.equal((await pool.query("select position_seconds from public.academy_progress where learner_id=$1",[publicId])).rows[0].position_seconds,99);

    const studioId=randomUUID(),shopId=randomUUID(),otherId=randomUUID();
    for(const id of [studioId,otherId]){
      await pool.query("insert into auth.users values($1,$2)",[id,email]);
      await pool.query("insert into public.profiles(id,shop_id,email,full_name) values($1,$2,$3,$4)",[id,shopId,email,id===studioId?"Studio learner":"Other studio learner"]);
    }
    tenant={userId:studioId,shopId,email,role:"madam"};
    // Concurrent first requests must resolve to one permanent studio learner,
    // and must not inherit a public learner with the same email or cookie.
    const both=await Promise.all([auth.getLearner(),auth.getLearner()]);
    const studioLearner=both[0];
    assert.equal(studioLearner.authKind,"studio");
    assert.equal(studioLearner.id,both[1].id);
    assert.notEqual(studioLearner.id,publicId);
    assert.equal(studioLearner.fullName,"Studio learner");
    assert.equal(cookies.get(auth.LEARNER_COOKIE),publicCookie);
    assert.equal(emails.length,1,"no second OTP email");
    cookies.clear();
    assert.equal((await auth.getLearner()).id,studioLearner.id);
    // The studio password alone must not authorize a public applicant's private files.
    assert.equal((await identity.materialIdentity())[4],null);
    // A verified identity is not an enrolment. Direct progress and quiz calls cannot self-enrol.
    assert.equal((await progress.POST(new Request("https://fixture.test",{method:"POST",body:"{}"}),{params:Promise.resolve({id:lessonId})})).status,404);
    assert.equal((await pool.query("select count(*)::int n from public.academy_enrollments where learner_id=$1",[studioLearner.id])).rows[0].n,0);
    const course2=(await pool.query("insert into public.academy_courses(slug,title,published) values('advanced','Advanced',true) returning id")).rows[0].id;
    const quizId=(await pool.query("insert into public.academy_lessons(course_id,title,kind,quiz) values($1,'Quiz','quiz',$2) returning id",[course2,JSON.stringify([{q:"Question",options:["A","B"],correct:0}])])).rows[0].id;
    const quiz=load("app/api/academy/lessons/[id]/quiz/route");
    assert.equal((await quiz.POST(new Request("https://fixture.test",{method:"POST",body:JSON.stringify({answers:[0]})}),{params:Promise.resolve({id:quizId})})).status,404);
    const media=(await pool.query("insert into public.academy_media(kind,filename,content_type,size_bytes,storage_key,status) values('video','lesson.mp4','video/mp4',10,'synthetic-media','ready') returning *")).rows[0];
    await pool.query("update public.academy_lessons set media_id=$1 where id=$2",[media.id,lessonId]);
    const access=load("lib/academy/access");
    assert.equal((await access.mediaAccess(media)).allowed,false);
    const entitlement=load("lib/academy/course-enrolment");
    assert.equal(await entitlement.isCourseEnrolled(studioLearner.id,courseId),false);
    // The real enrollment and progress APIs use the signed-in studio identity.
    assert.equal((await enroll.POST(new Request("https://fixture.test",{method:"POST",headers:{"Content-Type":"application/json"},body:"{}"}),{params:Promise.resolve({slug:"start"})})).status,200);
    assert.equal((await progress.POST(new Request("https://fixture.test",{method:"POST",body:JSON.stringify({position:8,completed:false})}),{params:Promise.resolve({id:lessonId})})).status,200);
    assert.equal(await entitlement.isCourseEnrolled(studioLearner.id,courseId),true);
    assert.deepEqual(await access.mediaAccess(media),{allowed:true,cache:"private, no-store"});
    assert.equal(await entitlement.isCourseEnrolled(studioLearner.id,course2),false);
    assert.equal((await quiz.POST(new Request("https://fixture.test",{method:"POST",body:JSON.stringify({answers:[0]})}),{params:Promise.resolve({id:quizId})})).status,404);
    assert.deepEqual((await load("lib/academy/data").listEnrolledCourses(studioLearner.id)).map(c=>c.id),[courseId]);
    const saved=(await pool.query("select learner_id,position_seconds from public.academy_progress order by position_seconds")).rows;
    assert.deepEqual(saved,[{learner_id:studioLearner.id,position_seconds:8},{learner_id:publicId,position_seconds:99}]);

    tenant={...tenant,userId:otherId};
    const other=await auth.getLearner();
    assert.notEqual(other.id,studioLearner.id);
    assert.notEqual(other.id,publicId);
    assert.equal(await entitlement.isCourseEnrolled(other.id,courseId),false);
    assert.equal((await access.mediaAccess(media)).allowed,false);
    assert.equal((await progress.POST(new Request("https://fixture.test",{method:"POST",body:"{}"}),{params:Promise.resolve({id:lessonId})})).status,404);
    assert.equal((await pool.query("select count(*)::int as n from public.academy_progress where learner_id=$1",[other.id])).rows[0].n,0);

    // Prospective completion: neither a direct flag nor a seek to the end
    // earns video completion. Reading is an acknowledgment, not a quiz.
    tenant={...tenant,userId:studioId};
    const makeCourse=async(slug)=> (await pool.query("insert into public.academy_courses(slug,title,published) values($1,$1,true) returning id",[slug])).rows[0].id;
    const makeLesson=async(course,kind,body,mediaId=null,duration=0,quizBody=null)=> (await pool.query("insert into public.academy_lessons(course_id,title,kind,body,media_id,duration_seconds,quiz) values($1,'Synthetic lesson',$2,$3,$4,$5,$6) returning id",[course,kind,body,mediaId,duration,quizBody])).rows[0].id;
    const submit=async(lessonId,position,completed=true)=>progress.POST(new Request("https://fixture.test",{method:"POST",body:JSON.stringify({position,completed})}),{params:Promise.resolve({id:lessonId})});
    const join=async(slug)=>enroll.POST(new Request("https://fixture.test",{method:"POST",headers:{"Content-Type":"application/json"},body:"{}"}),{params:Promise.resolve({slug})});
    const participationCourse=await makeCourse("sample-participation");
    const reading=await makeLesson(participationCourse,"reading","Synthetic reading");
    const video=await makeLesson(participationCourse,"video",null,media.id,20);
    await join("sample-participation");
    assert.equal((await (await submit(reading,0)).json()).lessonCompleted,true);
    assert.equal((await (await submit(video,20)).json()).lessonCompleted,false);
    assert.equal((await pool.query("select video_participation_seconds,completed_at from public.academy_progress where learner_id=$1 and lesson_id=$2",[studioLearner.id,video])).rows[0].video_participation_seconds,0);
    assert.equal((await (await submit(video,0,false)).json()).lessonCompleted,false);
    // Advance fixture clock observations, not wall clock or production.
    await pool.query("update public.academy_progress set video_last_observed_at=now()-interval '10 seconds' where learner_id=$1 and lesson_id=$2",[studioLearner.id,video]);
    const completeVideo=await (await submit(video,20)).json();
    assert.equal(completeVideo.lessonCompleted,true);assert.ok(completeVideo.certificate);
    const participation=(await pool.query("select award_kind,lesson_count,quiz_count from public.academy_certificates where code=$1",[completeVideo.certificate])).rows[0];
    assert.deepEqual(participation,{award_kind:"participation",lesson_count:2,quiz_count:0});
    assert.equal((await (await submit(video,20)).json()).certificate,completeVideo.certificate);
    const assessedCourse=await makeCourse("sample-assessed");
    const assessedReading=await makeLesson(assessedCourse,"reading","Synthetic reading");
    const assessedQuiz=await makeLesson(assessedCourse,"quiz",null,null,0,JSON.stringify([{q:"Question",options:["Yes","No"],correct:0}]));
    await join("sample-assessed");
    await submit(assessedReading,0);
    // Seed a historical/suspicious completion marker without a passing attempt:
    // completion issuance still requires a graded quiz record.
    await pool.query("insert into public.academy_progress(learner_id,lesson_id,completed_at) values($1,$2,now())",[studioLearner.id,assessedQuiz]);
    assert.equal((await load("lib/academy/data").afterLessonComplete(studioLearner.id,assessedCourse)).certificate,null);
    const fail=await quiz.POST(new Request("https://fixture.test",{method:"POST",body:JSON.stringify({answers:[1]})}),{params:Promise.resolve({id:assessedQuiz})});
    assert.equal((await fail.json()).passed,false);
    const pass=await quiz.POST(new Request("https://fixture.test",{method:"POST",body:JSON.stringify({answers:[0]})}),{params:Promise.resolve({id:assessedQuiz})});
    const outcome=await pass.json();assert.ok(outcome.certificate);
    assert.deepEqual((await pool.query("select award_kind,lesson_count,quiz_count from public.academy_certificates where code=$1",[outcome.certificate])).rows[0],{award_kind:"quiz_assessed",lesson_count:2,quiz_count:1});
    // Historical certificate remains verifiable with legacy class and same number.
    await pool.query("insert into public.academy_enrollments(learner_id,course_id) values($1,$2)",[publicId,courseId]);
    await pool.query("insert into public.academy_certificates(code,learner_id,course_id,learner_name,course_title) values('SEW-ABCD-EFGH',$1,$2,'Public learner','START')",[publicId,courseId]);
    assert.equal((await load("lib/academy/data").afterLessonComplete(publicId,courseId)).certificate,"SEW-ABCD-EFGH");
    assert.equal((await pool.query("select award_kind from public.academy_certificates where code='SEW-ABCD-EFGH'")).rows[0].award_kind,"legacy");

    // A verified studio account's email change cannot replace or steal a learner ID.
    tenant={...tenant,userId:studioId,email:"new@example.test"};
    await pool.query("update public.profiles set email=$2 where id=$1",[studioId,tenant.email]);
    assert.equal((await auth.getLearner()).id,studioLearner.id);
    assert.equal((await auth.getLearner()).email,tenant.email);
    // Existing platform switches and role denials block studio learning even if
    // an unrelated public cookie is present.
    cookies.set(auth.LEARNER_COOKIE,publicCookie);
    await pool.query("insert into public.system_menu_settings values('curriculum',false),('webinars',false)");
    assert.equal(await auth.getLearner(),null);
    assert.equal((await enroll.POST(new Request("https://fixture.test",{method:"POST",headers:{"Content-Type":"application/json"},body:"{}"}),{params:Promise.resolve({slug:"start"})})).status,401);
    await pool.query("update public.system_menu_settings set enabled=true");
    tenant={...tenant,role:"staff"};
    await pool.query("insert into public.system_role_access values('staff','curriculum',false,false),('staff','webinars',false,false)");
    load("lib/role-access.server").invalidateRoleAccessCache();
    assert.equal(await auth.getLearner(),null);
    tenant={...tenant,role:"madam"};
    await pool.query("update public.academy_courses set published=false where id=$1",[courseId]);
    assert.equal((await enroll.POST(new Request("https://fixture.test",{method:"POST",headers:{"Content-Type":"application/json"},body:"{}"}),{params:Promise.resolve({slug:"start"})})).status,404);

    // Even a forged database token/code for a studio learner is not an
    // email-login credential; only the password session can operate that ID.
    tenant=null;cookies.clear();
    const fakeCode="123456",token="fake-studio-token-fixture-only-123456789";
    await pool.query("insert into public.academy_auth_codes(learner_id,code_hash,token_hash,expires_at) values($1,$2,$3,now()+interval '1 day')",[studioLearner.id,sha(studioLearner.id+":"+fakeCode),sha(token)]);
    await pool.query("insert into public.academy_learner_sessions(token_hash,learner_id,expires_at) values($1,$2,now()+interval '1 day')",[sha(token),studioLearner.id]);
    cookies.set(auth.LEARNER_COOKIE,token);
    assert.equal(await auth.getLearner(),null);
    assert.equal(await auth.verifyCode("new@example.test",fakeCode),null);
    assert.equal(await auth.verifyLinkToken(token),null);
    await assert.rejects(auth.startSession(studioLearner.id),/unavailable/);
    assert.equal((await progress.POST(new Request("https://fixture.test",{method:"POST",body:"{}"}),{params:Promise.resolve({id:lessonId})})).status,401);

    // Account deletion preserves historic learner/progress records without
    // allowing those records to become public email accounts.
    await pool.query("delete from auth.users where id=$1",[studioId]);
    const retired=(await pool.query("select auth_kind,studio_user_id from public.academy_learners where id=$1",[studioLearner.id])).rows[0];
    assert.deepEqual(retired,{auth_kind:"studio",studio_user_id:null});
    assert.equal((await pool.query("select position_seconds from public.academy_progress where learner_id=$1 and lesson_id=$2",[studioLearner.id,lessonId])).rows[0].position_seconds,8);
    assert.equal(await auth.getLearner(),null);
    cookies.set(auth.LEARNER_COOKIE,publicCookie);
    assert.equal((await auth.getLearner()).id,publicId);
  } finally { await pool.end(); }
});
