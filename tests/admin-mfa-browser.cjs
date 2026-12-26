// Built candidate against disposable local PG; no external provider or live accounts.
const assert=require("node:assert/strict"),{createHmac,createHash,randomBytes,randomUUID}=require("node:crypto"),{Pool}=require("pg"),{hash}=require("@node-rs/argon2"),{chromium}=require("playwright");
const db=process.env.ADMIN_MFA_TEST_DB, base=new URL(process.env.STUDIO_TEST_URL||"http://127.0.0.1:3241");
assert.equal(new URL(db).hostname,"127.0.0.1");assert.equal(new URL(db).pathname,"/admin_mfa_fixture");assert.equal(base.hostname,"127.0.0.1");
const password="Fixture-password-not-real-2027";
function otp(seed,offset=0){
 let acc=0,bits=0,bytes=[];
 for(const char of seed){acc=(acc<<5)|"ABCDEFGHIJKLMNOPQRSTUVWXYZ234567".indexOf(char);bits+=5;if(bits>=8){bytes.push((acc>>>(bits-8))&255);bits-=8;}}
 const b=Buffer.alloc(8);b.writeBigUInt64BE(BigInt(Math.floor(Date.now()/30000)+offset));const h=createHmac("sha1",Buffer.from(bytes)).update(b).digest();return String((h.readUInt32BE(h[19]&15)&0x7fffffff)%1000000).padStart(6,"0");
}
(async()=>{
 const pool=new Pool({connectionString:db}),browser=await chromium.launch({executablePath:process.env.STUDIO_TEST_CHROMIUM,headless:true,args:["--no-sandbox"]});
 try{
  const id=randomUUID(),email=id+"@example.invalid";
  await pool.query("insert into auth.users(id,email) values($1,$2)",[id,email]);
  await pool.query("insert into private.credentials(user_id,password_hash) values($1,$2)",[id,await hash(password)]);
  await pool.query("insert into public.system_admins(id,email,full_name,is_super,areas) values($1,$2,'Fixture administrator',true,'{}')",[id,email]);
  const ctx=await browser.newContext({viewport:{width:390,height:900}}),other=await browser.newContext({viewport:{width:1440,height:900}});
  for(const c of [ctx,other])await c.route("**/*",r=>new URL(r.request().url()).origin===base.origin?r.continue():r.abort());
  const page=await ctx.newPage(),second=await other.newPage();
  await second.goto(base.href+"admin");
  async function api(p,url,body,method=body?"POST":"GET"){return p.evaluate(async({url,body,method})=>{const r=await fetch(url,{method,headers:{"Content-Type":"application/json"},...(body?{body:JSON.stringify(body)}:{})});return {status:r.status,data:await r.json(),cache:r.headers.get("cache-control")};},{url,body,method});}
  assert.equal((await api(second,"/api/admin-auth/login",{email,password})).status,200);
  assert.equal((await api(second,"/api/admin-auth/me")).status,200);
  if(process.env.MFA_TEST_DEFAULT_OFF==="1"){
    const st=await api(second,"/api/admin-auth/mfa");assert.deepEqual(st.data,{enabled:false,canEnroll:false});
    assert.equal((await api(second,"/api/admin-auth/mfa",{action:"begin",password})).status,503);
    // Simulate an already-enrolled factor after key loss. Missing key must not
    // silently permit password-only access; an unused offline code can recover.
    const recover=randomBytes(16).toString("hex");
    await pool.query("insert into private.admin_mfa(admin_id,version,encrypted_secret,enabled_at,last_counter) values($1,$2,'fixture-unavailable-key',now(),0)",[id,randomUUID()]);
    await pool.query("insert into private.admin_mfa_recovery(admin_id,digest) values($1,$2)",[id,createHash("sha256").update(recover).digest("hex")]);
    assert.equal((await api(second,"/api/admin-auth/me")).status,401);
    assert.equal((await api(second,"/api/admin-auth/login",{email,password,factorCode:"123456"})).status,503);
    assert.equal((await api(second,"/api/admin-auth/login",{email,password,factorCode:recover})).status,200);
    assert.equal((await api(second,"/api/admin-auth/me")).status,200);
    console.log("PASS: default-off existing sign-in, enrollment denied, enrolled factor stays enforced after key loss, offline recovery works");return;
  }

  await page.goto(base.href+"admin");
  await page.locator("#admin-email").fill(email);
  await page.locator("#admin-password").fill(password);
  const initialLogin=page.waitForResponse(r=>r.url().endsWith("/api/admin-auth/login")&&r.request().method()==="POST");
  await page.getByRole("button",{name:"Sign in to platform"}).click();
  assert.equal((await initialLogin).status(),200);
  await page.goto(base.href+"admin/security");
  await page.getByText("Two-step verification: Disabled",{exact:true}).waitFor();
  const availability=await api(page,"/api/admin-auth/mfa");
  assert.equal(availability.data.enabled,false);
  assert.equal(availability.data.canEnroll,true);
  await page.getByLabel("Current password").fill(password);
  const beginResponse=page.waitForResponse(r=>r.url().endsWith("/api/admin-auth/mfa")&&r.request().method()==="POST");
  await page.getByRole("button",{name:"Set up two-step verification"}).click();
  const begin=await beginResponse;
  assert.equal(begin.status(),200);assert.match(begin.headers()["cache-control"],/no-store/);
  const {secret}=await begin.json();assert.match(secret,/^[A-Z2-7]{32}$/);
  await page.getByLabel("Current password").fill(password);
  const firstCode=otp(secret);
  await page.getByLabel("Authenticator code").fill(firstCode);
  const confirmedResponse=page.waitForResponse(r=>r.url().endsWith("/api/admin-auth/mfa")&&r.request().method()==="POST");
  await page.getByRole("button",{name:"Verify and enable"}).click();
  const confirmed=await confirmedResponse;assert.equal(confirmed.status(),200);
  const {recoveryCodes}=await confirmed.json();assert.equal(recoveryCodes.length,8);
  await page.getByText("Save your recovery codes now").waitFor();
  assert.equal((await api(second,"/api/admin-auth/me")).status,401);
  assert.equal((await api(page,"/api/admin-auth/me")).status,200);
  const stored=(await pool.query("select encrypted_secret,enabled_at from private.admin_mfa where admin_id=$1",[id])).rows[0];
  assert.ok(stored.enabled_at);assert.ok(!stored.encrypted_secret.includes(secret));
  const recoveryDigest=(await pool.query("select digest from private.admin_mfa_recovery where admin_id=$1",[id])).rows;
  assert.equal(recoveryDigest.length,8);assert.ok(recoveryDigest.every(r=>/^[a-f0-9]{64}$/.test(r.digest)&&!recoveryCodes.includes(r.digest)));
  await page.getByRole("button",{name:"I have saved my codes"}).click();
  await api(page,"/api/admin-auth/logout",{});
  await page.goto(base.href+"admin");
  await page.locator("#admin-email").fill(email);
  await page.locator("#admin-password").fill(password);
  await page.getByRole("button",{name:"Sign in to platform"}).click();
  await page.locator("#admin-factor-code").waitFor();
  assert.equal((await api(page,"/api/admin-auth/me")).status,401);
  // Enrollment OTP cannot be reused even after obtaining a new password login.
  const reused=await api(page,"/api/admin-auth/login",{email,password,factorCode:firstCode});assert.equal(reused.status,401);
  await page.locator("#admin-factor-code").fill(recoveryCodes[0]);
  const loginResponse=page.waitForResponse(r=>r.url().endsWith("/api/admin-auth/login")&&r.request().method()==="POST");
  await page.getByRole("button",{name:"Sign in to platform"}).click();assert.equal((await loginResponse).status(),200);
  assert.equal((await api(page,"/api/admin-auth/me")).status,200);
  assert.equal((await api(second,"/api/admin-auth/login",{email,password,factorCode:recoveryCodes[0]})).status,401);
  assert.equal((await api(second,"/api/admin-auth/me")).status,401);
  await api(page,"/api/admin-auth/logout",{});
  const nextCode=otp(secret,1);
  assert.equal((await api(page,"/api/admin-auth/login",{email,password,factorCode:nextCode})).status,200);
  assert.equal((await api(page,"/api/admin-auth/me")).status,200);
  // A fresh password login cannot reset the shared MFA attempt budget.
  assert.equal((await api(second,"/api/admin-auth/login",{email,password,factorCode:firstCode})).status,401);
  assert.equal((await api(second,"/api/admin-auth/login",{email,password,factorCode:recoveryCodes[2]})).status,429);
  assert.equal((await api(second,"/api/admin-auth/me")).status,401);
  const denied=await api(page,"/api/admin-auth/mfa",{action:"disable",password,code:firstCode});assert.equal(denied.status,400);
  const disabled=await api(page,"/api/admin-auth/mfa",{action:"disable",password,code:recoveryCodes[1]});assert.equal(disabled.status,200);
  assert.equal((await api(page,"/api/admin-auth/me")).status,401);
  assert.equal((await api(page,"/api/admin-auth/login",{email,password})).status,200);
  assert.equal((await api(page,"/api/admin-auth/me")).status,200);
  assert.equal((await pool.query("select count(*)::int n from private.admin_mfa where admin_id=$1",[id])).rows[0].n,0);
  const logs=(await pool.query("select action,details from public.system_platform_audit_log where admin_id=$1 and entity='admin_security'",[id])).rows;
  assert.deepEqual(logs.map(r=>r.action).sort(),["admin.mfa_disabled","admin.mfa_enabled","admin.mfa_recovery_used","admin.mfa_recovery_used"].sort());
  assert.ok(logs.every(l=>JSON.stringify(l.details)==="{}"));
  console.log("PASS: existing admin login, optional mobile enrollment, encrypted seed, saved recovery codes, replay prevention, session invalidation, TOTP/recovery login and safe disable");
  // Separate identity for password recovery so earlier attempt limits cannot
  // be reset by creating new sessions.
  const resetId=randomUUID(),resetEmail=resetId+"@example.invalid";
  await pool.query("insert into auth.users(id,email) values($1,$2)",[resetId,resetEmail]);
  await pool.query("insert into private.credentials(user_id,password_hash) values($1,$2)",[resetId,await hash(password)]);
  await pool.query("insert into public.system_admins(id,email,full_name,is_super,areas) values($1,$2,'Recovery fixture administrator',false,ARRAY['studios'])",[resetId,resetEmail]);
  assert.equal((await api(second,"/api/admin-auth/login",{email:resetEmail,password})).status,200);
  const setup=await api(second,"/api/admin-auth/mfa",{action:"begin",password});assert.equal(setup.status,200);
  const recoveredSetup=await api(second,"/api/admin-auth/mfa",{action:"confirm",password,code:otp(setup.data.secret)});assert.equal(recoveredSetup.status,200);
  const codes=recoveredSetup.data.recoveryCodes,changedPassword="Fixture-password-changed-2027";
  const changed=await api(second,"/api/admin-auth/change-password",{current:password,next:changedPassword});assert.equal(changed.status,200);
  assert.equal((await api(second,"/api/admin-auth/me")).status,401);
  assert.equal((await api(second,"/api/admin-auth/login",{email:resetEmail,password:changedPassword})).data.mfaRequired,true);
  assert.equal((await api(second,"/api/admin-auth/login",{email:resetEmail,password:changedPassword,factorCode:codes[0]})).status,200);
  const resetToken=randomBytes(32).toString("hex"),finalPassword="Fixture-password-reset-2027";
  await pool.query("insert into private.admin_password_reset_tokens(admin_id,token_hash,expires_at) values($1,$2,now()+interval '10 minutes')",[resetId,createHash("sha256").update(resetToken).digest("hex")]);
  const resetResult=await api(second,"/api/admin-auth/reset-password",{token:resetToken,password:finalPassword});assert.equal(resetResult.status,200);
  assert.equal((await api(second,"/api/admin-auth/me")).status,401);
  assert.equal((await api(second,"/api/admin-auth/reset-password",{token:resetToken,password:finalPassword})).status,400);
  assert.equal((await api(second,"/api/admin-auth/login",{email:resetEmail,password:finalPassword})).data.mfaRequired,true);
  assert.equal((await api(second,"/api/admin-auth/login",{email:resetEmail,password:finalPassword,factorCode:codes[1]})).status,200);
  assert.equal((await api(second,"/api/admin-auth/me")).status,200);
  assert.ok((await pool.query("select enabled_at from private.admin_mfa where admin_id=$1",[resetId])).rows[0].enabled_at);
  console.log("PASS: enrolled delegated admin password change and one-time reset revoke sessions without resetting MFA, subsequent factor required");

 }finally{await browser.close();await pool.end();}
})().catch(e=>{console.error(e);process.exit(1);});
