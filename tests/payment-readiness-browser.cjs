// Actual local route/browser protection and visuals. No processor calls or credentials.
const assert=require("node:assert/strict"),{randomUUID,randomBytes,createHash,createHmac}=require("node:crypto"),{Pool}=require("pg"),{hash:argonHash}=require("@node-rs/argon2"),{chromium}=require("playwright"),fs=require("node:fs");
const db=new URL(process.env.DATABASE_URL),base=new URL(process.env.PAYMENT_TEST_BASE||"http://127.0.0.1:3417");
assert.equal(db.hostname,"127.0.0.1");assert.equal(db.pathname,"/payment_sandbox");assert.equal(base.hostname,"127.0.0.1");assert.equal(process.env.PAYMENT_TEST_DISPOSABLE_DB,"1");assert.notEqual(process.env.SEW_PAYMENT_SANDBOX_ENABLED,"1");
const pool=new Pool({connectionString:db.href}),sha=v=>createHash("sha256").update(v).digest("hex"),users=[];
async function makeAdmin(areas,disabled=false){
 const id=randomUUID(),email=id+"@example.invalid",token=randomBytes(32).toString("base64url");users.push(id);
 await pool.query("insert into auth.users(id,email) values($1,$2)",[id,email]);await pool.query("insert into public.system_admins(id,email,full_name,is_super,areas,disabled_at) values($1,$2,'Synthetic admin',false,$3,$4)",[id,email,areas,disabled?new Date():null]);await pool.query("insert into private.sessions(token_hash,user_id,expires_at) values($1,$2,now()+interval '10 minutes')",[sha(token),id]);return token;
}
async function routeSafety(context){await context.route("**/*",r=>new URL(r.request().url()).origin===base.origin?r.continue():r.abort());}
(async()=>{
 let browser;
 try{
 const ref="psb-"+randomUUID(),fixture=randomUUID(),other=randomUUID(),admin=randomUUID(),req=randomUUID(),merchant="psb_fixture",destination="ACCT_fixture",fingerprint="a".repeat(64);
 const insert="insert into private.payment_sandbox_intents(reference,request_key,admin_id,fixture_tenant,fixture_item,provider,scenario,currency,channel,amount,commission,merchant,destination,key_fingerprint) values($1,$2,$3,$4,$5,'paystack','freelancer','GHS','card',10000,600,$6,$7,$8)";
 await pool.query(insert,[ref,req,admin,fixture,other,merchant,destination,fingerprint]);
 await assert.rejects(pool.query(insert,["psb-"+randomUUID(),req,admin,randomUUID(),randomUUID(),merchant,destination,fingerprint]),/duplicate/);
 await pool.query("update private.payment_sandbox_intents set state='verified_test',provider_transaction='fixture-verified',verified_at=now() where reference=$1",[ref]);
 const r2="psb-"+randomUUID();await pool.query(insert,[r2,randomUUID(),admin,randomUUID(),randomUUID(),merchant,destination,fingerprint]);
 await assert.rejects(pool.query("update private.payment_sandbox_intents set state='verified_test',provider_transaction='fixture-verified',verified_at=now() where reference=$1",[r2]),/duplicate/);
 await pool.query("delete from private.payment_sandbox_intents");
 assert.equal((await fetch(base.origin+"/api/admin/payment-readiness")).status,401);
 for(const provider of ["paystack","stripe"]){assert.equal((await fetch(base.origin+"/api/payment-sandbox/"+provider+"/webhook",{method:"POST",body:"{}"})).status,404);}
 browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_HEADLESS||"/usr/bin/chromium",args:["--no-sandbox"]});
 for(const [kind,areas,allowed,disabled] of [["academy",["academy"],false,false],["disabled",["integrations"],false,true],["integration",["integrations"],true,false]]){
  const ctx=await browser.newContext({viewport:{width:390,height:844},serviceWorkers:"block"});await routeSafety(ctx);await ctx.addCookies([{name:"sew_session",value:await makeAdmin(areas,disabled),url:base.origin,httpOnly:true,sameSite:"Lax"}]);
  const p=await ctx.newPage(),errors=[];p.on("pageerror",e=>errors.push(e.message));await p.goto(base.origin+"/admin/payment-readiness",{waitUntil:"domcontentloaded",timeout:120000});
  if(allowed){
   await p.getByRole("heading",{name:"Payment readiness",exact:true}).waitFor({timeout:90000});
   assert.equal(await p.getByRole("button",{name:"Create test checkout"}).isEnabled(),false);
   const data=await p.evaluate(async()=>await(await fetch("/api/admin/payment-readiness")).json());
   assert.equal(data.liveEnabled,false);assert.equal(data.sandboxEnabled,false);assert.deepEqual(data.fixtures,[]);
   assert.equal(await p.evaluate(async()=> (await fetch("/api/admin/payment-readiness",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({action:"create",provider:"paystack",scenario:"subscription",channel:"card",requestKey:crypto.randomUUID()})})).status),404);
   await p.getByLabel("Scenario").selectOption("freelancer");
   for(const width of [390,768,1440]){await p.setViewportSize({width,height:900});assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),width+" overflow");await p.screenshot({path:"review-screens/payment-admin-"+width+".png",fullPage:true,style:"nextjs-portal{visibility:hidden !important}"});}
   assert.deepEqual(errors,[]);
   await p.goto(base.origin+"/admin/integrations");await p.getByRole("link",{name:"Open payment readiness"}).waitFor({timeout:90000});
  }else{await p.getByRole("heading",{name:"Integration administrator access required"}).waitFor({timeout:90000});assert.equal(await p.getByRole("button",{name:"Create test checkout"}).count(),0);}
  await ctx.close();console.log(kind+": correct access");
 }
 // Existing real independent business sign-in is not modified. Create a linked synthetic MFA recovery session.
 const uid=randomUUID(),email="business-fixture-"+uid+"@example.invalid",version=randomUUID(),password="Fictional-browser-password-123!",invite=randomBytes(32).toString("base64url"),recovery=randomBytes(16).toString("hex");
 const digest=createHmac("sha256",Buffer.from(process.env.STUDIO_MFA_RECOVERY_HMAC_KEY,"hex")).update(JSON.stringify(["sewsiness-studio-recovery-v1",uid,version,recovery])).digest("hex");
 await pool.query("insert into auth.users(id,email) values($1,$2)",[uid,email]);users.push(uid);
 await pool.query("insert into private.credentials(user_id,password_hash) values($1,$2)",[uid,await argonHash(password)]);
 await pool.query("insert into private.studio_mfa(user_id,version,encrypted_secret,enabled_at) values($1,$2,'fixture-recovery-only',now())",[uid,version]);
 await pool.query("insert into private.studio_mfa_recovery(user_id,digest) values($1,$2)",[uid,digest]);
 await pool.query("insert into private.business_accounts(user_id,linked_user_id,email,display_name) values($1,$1,$2,'Synthetic business leader')",[uid,email]);
 await pool.query("insert into private.business_invites(account_id,token_hash,expires_at) values($1,$2,now()+interval '10 minutes')",[uid,sha(invite)]);
 const ctx=await browser.newContext({viewport:{width:390,height:844},serviceWorkers:"block"});await routeSafety(ctx);const p=await ctx.newPage();
 await p.goto(base.origin+"/management#invite="+invite,{waitUntil:"domcontentloaded",timeout:120000});await p.getByRole("heading",{name:"Activate your access."}).waitFor({timeout:90000});
 await p.getByLabel("Email address").fill(email);await p.getByLabel("Password",{exact:true}).fill(password);await p.getByRole("button",{name:"Continue securely"}).click();await p.getByLabel("Authenticator or unused recovery code").fill(recovery);await p.getByRole("button",{name:"Continue securely"}).click();await p.getByRole("heading",{name:"Welcome, Synthetic business leader."}).waitFor({timeout:90000});
 await p.getByRole("button",{name:"Subscriptions",exact:true}).click();await p.getByRole("heading",{name:"Payment readiness",exact:true}).waitFor();
 const data=await p.evaluate(async()=>await(await fetch("/api/business/overview")).json());assert.equal(data.paymentReadiness.length,2);assert.ok(!JSON.stringify(data.paymentReadiness).includes("sk_test_"));assert.equal(await p.evaluate(async()=> (await fetch("/api/admin/payment-readiness")).status),401);
 for(const width of [390,768,1440]){await p.setViewportSize({width,height:900});assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),width+" overflow");await p.screenshot({path:"review-screens/payment-ceo-"+width+".png",fullPage:true,style:"nextjs-portal{visibility:hidden !important}"});}
 assert.equal(await p.getByRole("button",{name:"Create test checkout"}).count(),0);
 await ctx.close();console.log("CEO signed-in status, technical API denied, 390/768/1440 screens pass; immutable duplicate check and disabled webhook pass.");
 }finally{await browser?.close();await pool.end();}
})().catch(e=>{console.error(e);process.exitCode=1});
