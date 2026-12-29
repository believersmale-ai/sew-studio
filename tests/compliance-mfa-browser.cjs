// Built app + full migrated disposable localhost fixture. No SMTP, production DB,
// live user or physical authenticator. Directly seed synthetic reset token.
const assert=require("node:assert/strict"),{createHmac,createHash,randomUUID,randomBytes}=require("node:crypto"),{Pool}=require("pg"),{hash}=require("@node-rs/argon2"),{chromium}=require("playwright");
const db=process.env.ADMIN_MFA_TEST_DB,base=new URL(process.env.STUDIO_TEST_URL||"http://127.0.0.1:3299");assert.equal(new URL(db).hostname,"127.0.0.1");assert.equal(new URL(db).pathname,"/admin_mfa_fixture");assert.equal(base.hostname,"127.0.0.1");
const password="Synthetic-admin-only-2027!",replacement="Synthetic-new-admin-2027!",digest=v=>createHash("sha256").update(v).digest("hex");
function otp(seed){let acc=0,bits=0,bytes=[];for(const ch of seed){acc=(acc<<5)|"ABCDEFGHIJKLMNOPQRSTUVWXYZ234567".indexOf(ch);bits+=5;if(bits>=8){bytes.push((acc>>>(bits-8))&255);bits-=8;}}const b=Buffer.alloc(8);b.writeBigUInt64BE(BigInt(Math.floor(Date.now()/30000)));const h=createHmac("sha1",Buffer.from(bytes)).update(b).digest();return String((h.readUInt32BE(h[19]&15)&0x7fffffff)%1000000).padStart(6,"0");}
(async()=>{const pool=new Pool({connectionString:db}),browser=await chromium.launch({headless:true,executablePath:process.env.STUDIO_TEST_CHROMIUM,args:["--no-sandbox"]});try{
 async function ctx(){const c=await browser.newContext({viewport:{width:390,height:900},serviceWorkers:"block"});await c.route("**/*",r=>new URL(r.request().url()).origin===base.origin?r.continue():r.abort());return c;}
 const api=(c,p,data,method=data?"POST":"GET")=>c.request.fetch(new URL(p,base).href,{method,headers:{"Content-Type":"application/json","Sec-Fetch-Site":"same-origin","Origin":"https://sewsiness.com"},...(data===undefined?{}:{data})});
 for(const isSuper of [true,false]){
  const id=randomUUID(),email=id+"@example.invalid",area=isSuper?[]:["compliance"],route=isSuper?"/api/admin/compliance":"/api/admin/privacy-rights";
  await pool.query("insert into auth.users(id,email) values($1,$2)",[id,email]);await pool.query("insert into private.credentials(user_id,password_hash) values($1,$2)",[id,await hash(password)]);await pool.query("insert into public.system_admins(id,email,full_name,is_super,areas) values($1,$2,'Synthetic administrator',$3,$4)",[id,email,isSuper,area]);if(!isSuper)await pool.query("insert into private.data_protection_reviewer_grants(admin_id,review_requests,review_retention) values($1,true,true)",[id]);
  const c=await ctx(),other=await ctx();
  assert.equal((await api(c,"/api/admin-auth/login",{email,password})).status(),200);assert.equal((await api(c,route)).status(),200);
  const begin=await api(c,"/api/admin-auth/mfa",{action:"begin",password});assert.equal(begin.status(),200);const {secret}=await begin.json();assert.ok(secret);
  const enabled=await api(c,"/api/admin-auth/mfa",{action:"confirm",password,code:otp(secret)});assert.equal(enabled.status(),200);const {recoveryCodes}=await enabled.json();assert.equal(recoveryCodes.length,8);
  assert.equal((await api(c,route)).status(),200);
  const before=(await pool.query("select version,encrypted_secret,enabled_at from private.admin_mfa where admin_id=$1",[id])).rows[0];
  // Even a separately-created valid password session has no factor version.
  const unmarked=randomBytes(32).toString("base64url");await pool.query("insert into private.sessions(token_hash,user_id,expires_at) values($1,$2,now()+interval '1 hour')",[digest(unmarked),id]);await other.addCookies([{name:"sew_session",value:unmarked,url:base.origin,httpOnly:true}]);assert.equal((await api(other,route)).status(),401);
  const reset=randomBytes(32).toString("hex");await pool.query("insert into private.admin_password_reset_tokens(admin_id,token_hash,expires_at) values($1,$2,now()+interval '10 minutes')",[id,digest(reset)]);
  const resetter=await ctx();const r=await api(resetter,"/api/admin-auth/reset-password",{token:reset,password:replacement});assert.equal(r.status(),200,await r.text());assert.equal((await api(resetter,"/api/admin-auth/reset-password",{token:reset,password:replacement})).status(),400);
  assert.equal((await api(c,route)).status(),401);assert.equal((await api(other,route)).status(),401);
  const after=(await pool.query("select version,encrypted_secret,enabled_at from private.admin_mfa where admin_id=$1",[id])).rows[0];assert.deepEqual(after,before);
  const challenge=await api(c,"/api/admin-auth/login",{email,password:replacement});assert.equal(challenge.status(),200);assert.equal((await challenge.json()).mfaRequired,true);assert.equal((await api(c,route)).status(),401);
  assert.equal((await api(c,"/api/admin-auth/login",{email,password:replacement,factorCode:recoveryCodes[0]})).status(),200);assert.equal((await api(c,route)).status(),200);
  assert.equal((await api(other,"/api/admin-auth/login",{email,password:replacement,factorCode:recoveryCodes[0]})).status(),401);
  if(isSuper){assert.equal((await api(c,"/api/admin/privacy-rights")).status(),403);}else{assert.equal((await api(c,"/api/admin/compliance")).status(),403);assert.equal((await api(c,"/api/admin/privacy-retention")).status(),200);await pool.query("update private.data_protection_reviewer_grants set revoked_at=now() where admin_id=$1",[id]);assert.equal((await api(c,route)).status(),403);}
  const logs=(await pool.query("select category,action,record_ref from private.compliance_audit where actor_id=$1 and category='security-admin'",[id])).rows;assert.ok(logs.some(x=>x.action==="admin.mfa_enabled"&&x.record_ref==="admin_security"));assert.ok(logs.some(x=>x.action==="admin.mfa_recovery_used"));assert.doesNotMatch(JSON.stringify(logs),new RegExp(secret+"|"+recoveryCodes[0]));
  await c.close();await other.close();await resetter.close();console.log((isSuper?"Super governance":"DPO rights")+" synthetic password reset preserves enrolled factor; old sessions/password-only/unmarked sessions blocked, new password + one-time recovery required, exact area/grant and redacted audit pass.");
 }
 }finally{await browser.close();await pool.end()}
})().catch(e=>{console.error(e);process.exitCode=1});
