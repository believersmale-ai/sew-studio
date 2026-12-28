const assert=require("node:assert/strict");
const {test}=require("node:test");
const fs=require("node:fs"), path=require("node:path"), vm=require("node:vm");
const ts=require("typescript"), {Pool}=require("pg");
const {randomUUID,createHash}=require("node:crypto");
const {hash}=require("@node-rs/argon2");
const root=path.resolve(__dirname,"../");
const origin="https://www.sewsiness.com";
const sha=s=>createHash("sha256").update(s).digest("hex");

function loader(pool,mail=[]){
 const modules=new Map();
 return function load(name){
  const file=path.resolve(root,name);
  if(modules.has(file))return modules.get(file);
  const exports={};modules.set(file,exports);
  const output=ts.transpileModule(fs.readFileSync(file,"utf8"),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
  new Function("exports","require",output)(exports,dep=>{
   if(dep==="@/lib/db/pool"||dep==="./pool")return {getPool:()=>pool};
   if(dep==="@/lib/mailer"||dep==="../mailer")return {sendEmailDetailed:async m=>{mail.push(m);return {ok:true}},emailProviderConfigured:async()=>"apps-script",sendEmail:async m=>{mail.push(m);return true}};
   if(dep.startsWith("@/"))return load("src/"+dep.slice(2)+".ts");
   if(dep.startsWith("."))return load(path.resolve(path.dirname(file),dep+".ts"));
   return require(dep);
  });
  return exports;
 };
}
test("confirmation gateway requires approved transactional flag and exact canonical token",()=>{
 const activation=loader(null)("src/lib/studio-registration-activation.ts");
 const token=activation.newStudioVerification();
 const mail=activation.studioActivationMail("owner@example.invalid",token);
 assert.equal(mail.body.includes(origin+"/studio/confirm?token="+token),true);
 let mode="transactional",enabled="false",sent=0;
 const context=vm.createContext({
  ContentService:{createTextOutput: output=>({setMimeType:()=>JSON.parse(output)}),MimeType:{JSON:"json"}},
  PropertiesService:{getScriptProperties:()=>({getProperty:k=>({SEWSINESS_SECRET:"a".repeat(48),SEWSINESS_MODE:mode,SEWSINESS_STUDIO_REGISTRATION_ENABLED:enabled}[k])})},
  Session:{getEffectiveUser:()=>({getEmail:()=>"sewsinessapp@gmail.com"})},
  MailApp:{getRemainingDailyQuota:()=>10,sendEmail:()=>{sent++}}
 });
 vm.runInContext(fs.readFileSync("integrations/google-apps-script/Code.gs","utf8"),context);
 const call=(overrides={})=>context.doPost({postData:{contents:JSON.stringify({secret:"a".repeat(48),channel:"email",type:mail.type,recipient:mail.to,title:mail.subject,body:mail.body,...overrides})}});
 assert.equal(call().ok,false);
 enabled="true"; mode="pilot";assert.equal(call().ok,false);
 mode="recovery";assert.equal(call().ok,false);
 mode="live";assert.equal(call().ok,false);
 mode="transactional";assert.equal(call().ok,true);
 assert.equal(call({body:mail.body.replace(origin,"https://example.invalid")}).ok,false);
 assert.equal(call({body:mail.body.replace(token,"short")}).ok,false);
 assert.equal(sent,1);
});

test("pending activation prevents sessions, scanners cannot consume, replay fails, resend is bounded",{skip:!process.env.STUDIO_REGISTRATION_TEST_DB},async()=>{
 const url=new URL(process.env.STUDIO_REGISTRATION_TEST_DB);
 assert.equal(url.hostname,"127.0.0.1");assert.equal(url.pathname,"/studio_registration_test");
 const pool=new Pool({connectionString:url.href});
 const mail=[];
 try{
  const {migrate}=await import("../scripts/migrate.mjs");
  await migrate(url.href,()=>{});
  const load=loader(pool,mail);
  const activation=load("src/lib/studio-registration-activation.ts");
  const route=load("src/app/studio/confirm/route.ts");
  const {AuthApi}=load("src/lib/db/auth.ts");
  const password="Fixture-only-Strong-password-123!";
  const userId=randomUUID(),email=userId+"@example.invalid",shop=(await pool.query("insert into public.shops(name,slug) values('Synthetic Studio',$1) returning id",[userId])).rows[0].id;
  await pool.query("insert into auth.users(id,email) values($1,$2)",[userId,email]);
  await pool.query("insert into private.credentials(user_id,password_hash) values($1,$2)",[userId,await hash(password)]);
  await pool.query("insert into public.profiles(id,email,full_name,role,shop_id) values($1,$2,'Synthetic Owner','madam',$3)",[userId,email,shop]);
  const verification=activation.newStudioVerification();
  const tx=await pool.connect();try{await tx.query("begin");await activation.stageStudioActivation(tx,userId,email,verification);await tx.query("commit");}finally{tx.release();}
  const lookup=(await pool.query("select token_hash,used_at from private.studio_registration_tokens where user_id=$1",[userId])).rows[0];
  assert.equal(lookup.token_hash,sha(verification));assert.notEqual(lookup.token_hash,verification);
  const browserCookies=new Map();
  const auth=new AuthApi({get:n=>browserCookies.get(n),set:(n,v)=>browserCookies.set(n,v),delete:n=>browserCookies.delete(n)});
  assert.match((await auth.signInWithPassword({email,password})).error.message,/Confirm your studio email/);
  assert.equal(browserCookies.size,0);
  assert.match((await new AuthApi(null,{verifyOnly:true}).signInWithPassword({email,password})).error.message,/Confirm your studio email/);
  await assert.rejects(pool.query("insert into private.sessions(token_hash,user_id,expires_at) values($1,$2,now()+interval '1 day')",[sha("synthetic"),userId]),/Studio email confirmation required/);
  await auth.resetPasswordForEmail(email,{redirectTo:origin+"/auth/callback?next=/reset-password"});
  assert.equal(mail.length,0);
  const page=await route.GET(new Request(origin+"/studio/confirm?token="+verification));
  assert.equal(page.status,200);assert.match(await page.text(),/Confirm email/);
  assert.equal((await pool.query("select used_at from private.studio_registration_tokens where user_id=$1",[userId])).rows[0].used_at,null);
  const forged=()=>new Request(origin+"/studio/confirm",{method:"POST",headers:{"content-type":"application/x-www-form-urlencoded",origin:"https://evil.invalid"},body:"token="+verification});
  assert.equal((await route.POST(forged())).status,403);
  await activation.resendStudioActivation(email);assert.equal(mail.length,0,"cooldown");
  await pool.query("update private.studio_registration_tokens set last_sent_at=now()-interval '6 minutes' where user_id=$1",[userId]);
  await Promise.all([activation.resendStudioActivation(email),activation.resendStudioActivation(email)]);
  assert.equal(mail.length,1,"concurrent resend sends only once");
  const newToken=new URL(mail[0].body.split("\n\n")[1]).searchParams.get("token");
  assert.notEqual(newToken,verification);
  assert.equal(await activation.confirmStudioActivation(verification),false,"old token rotated");
  const post=()=>new Request(origin+"/studio/confirm",{method:"POST",headers:{"content-type":"application/x-www-form-urlencoded",origin},body:"token="+newToken});
  const result=await Promise.all([route.POST(post()),route.POST(post())]);
  const targets=result.map(r=>r.headers.get("location")).sort();
  assert.deepEqual(targets,[origin+"/app?activation=confirmed",origin+"/studio/registration-sent?activation=invalid"].sort());
  assert.equal(browserCookies.size,0,"confirmation alone creates no session");
  assert.equal((await auth.signInWithPassword({email,password})).error,null);
  assert.equal(browserCookies.has("sew_session"),true);
  assert.equal(await activation.confirmStudioActivation(newToken),false);
  console.log("Disposable SQL: hash storage, no premature sign-in/reset, same-origin POST, atomic resend and redemption, replay prevention passed");
 }finally{await pool.end();}
});
