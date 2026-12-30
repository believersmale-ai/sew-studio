// Disposable actual web routes + private records. No provider network is permitted.
const assert=require("node:assert/strict"),{randomUUID,randomBytes,createHash}=require("node:crypto"),{Pool}=require("pg"),{chromium}=require("playwright"),fs=require("node:fs");
const base=new URL(process.env.PAYMENT_TEST_BASE),db=new URL(process.env.DATABASE_URL);
assert.equal(base.hostname,"127.0.0.1");assert.equal(db.hostname,"127.0.0.1");assert.equal(db.pathname,"/payment_sandbox");assert.equal(process.env.PAYMENT_TEST_DISPOSABLE_DB,"1");assert.equal(process.env.SEW_COMMERCIAL_ONLINE_ALLOWED,"0");
const pg=new Pool({connectionString:db.href}),q=(sql,args=[])=>pg.query(sql,args),one=async(sql,args=[])=> (await q(sql,args)).rows[0],sha=v=>createHash("sha256").update(v).digest("hex");
async function identity(role,shop){
 const id=randomUUID(),email=id+"@example.invalid",token=randomBytes(32).toString("base64url");await q("insert into auth.users(id,email) values($1,$2)",[id,email]);
 if(role==="super")await q("insert into public.system_admins(id,email,full_name,is_super) values($1,$2,'Synthetic technical admin',true)",[id,email]);
 else if(role==="freelancer")await q("insert into public.freelancer_profiles(id,email,full_name) values($1,$2,'Synthetic freelancer')",[id,email]);
 else await q("insert into public.profiles(id,email,full_name,role,shop_id) values($1,$2,'Synthetic studio member',$3,$4)",[id,email,role,shop]);
 await q("insert into private.sessions(token_hash,user_id,active_shop_id,expires_at) values($1,$2,$3,now()+interval '1 day')",[sha(token),id,shop??null]);return {id,email,token};
}
async function shop(){const id=randomUUID();await q("insert into public.shops(id,name,slug,plan,trial_ends_at) values($1,'Synthetic commercial fixture',$2,'trial',now()+interval '30 days')",[id,id]);await q("insert into public.settings(shop_id,studio_name,currency) values($1,'Synthetic commercial fixture','GHS')",[id]);return id;}
async function request(who,path,method="GET",body,origin=base.origin){const r=await fetch(base.origin+path,{method,headers:{"Content-Type":"application/json","Origin":origin,...(who?{Cookie:"sew_session="+who.token}:{})},...(body?{body:JSON.stringify(body)}:{})});return {status:r.status,data:await r.json().catch(()=>null)};}
(async()=>{
 let browser;
 try{
 const a=await identity("super"),sid=await shop(),other=await shop(),owner=await identity("madam",sid),staff=await identity("staff",sid),otherOwner=await identity("madam",other),freelancer=await identity("freelancer");
 const checkout={provider:"paystack",channel:"card",plan:"pro",cycle:"monthly",requestKey:randomUUID(),expectedAmountMinor:11900,confirmation:"PAY_ONCE"};
 assert.equal((await request(null,"/api/plan/checkout","POST",checkout)).status,403);
 assert.equal((await request(staff,"/api/plan/checkout","POST",checkout)).status,403);
 assert.equal((await request(owner,"/api/plan/checkout","POST",checkout)).status,503,"legacy key must not enable payment");
 assert.equal((await request(owner,"/api/plan/checkout","POST",checkout,"https://other.invalid")).status,403);
 assert.equal((await request(owner,"/api/admin/commercial-payments")).status,403);
 assert.equal((await request(null,"/api/commerce/webhook/paystack","POST",{})).status,404);
 assert.equal((await request(a,"/api/admin/commercial-payments")).status,200);
 const saved=await request(a,"/api/admin/integrations","PUT",{values:{commercial_paystack_secret:"sk_live_FAKE_LOCAL_ONLY_NEVER_A_KEY"},clear:[]});
 assert.equal(saved.status,200,JSON.stringify(saved.data).slice(0,200));
 await q("insert into private.subscription_prices(plan,cycle,amount_minor,enabled,updated_by) values('pro','monthly',11900,true,$1)",[a.id]);
 const draft={action:"stage",provider:"paystack",scope:"subscription",merchant_id:"ps_123456",mobile_money:false,commission_bps:0,commercial_evidence:"synthetic business approval",legal_evidence:"synthetic legal record",merchant_evidence:"synthetic merchant record",sandbox_evidence:"synthetic sandbox proof",webhook_evidence:"synthetic webhook proof",refund_evidence:"synthetic refund policy"};
 const staged=await request(a,"/api/admin/commercial-payments","POST",draft);assert.equal(staged.status,201,JSON.stringify(staged.data));const rel=staged.data.id;
 assert.equal((await request(a,"/api/admin/commercial-payments","POST",{action:"enable",id:rel,confirmation:"ENABLE APPROVED ONE-TIME PAYMENTS"})).status,409);
 assert.equal((await request(owner,"/api/commerce/status")).data.enabled,false);
 assert.equal((await request(owner,"/api/plan/checkout","POST",checkout)).status,503);
 assert.equal((await one("select count(*)::int n from private.commercial_payment_intents")).n,0);
 assert.equal((await one("select enabled_at from private.commercial_payment_releases where id=$1",[rel])).enabled_at,null);
 // Actual marketplace acceptance from the studio owner's route, not a
 // manually created job. Cross-tenant accept denied, accepted cost persisted.
 const post=(await one("insert into public.freelance_job_posts(shop_id,task_description,budget,status,created_by) values($1,'Synthetic marketplace job',100,'Open',$2) returning id",[sid,owner.id])).id;
 const application=(await one("insert into public.freelance_job_applications(post_id,freelancer_id,proposed_cost) values($1,$2,100) returning id",[post,freelancer.id])).id;
 const path="/api/freelance-job-posts/"+post;
 const denied=await request(otherOwner,path,"PATCH",{action:"accept",applicationId:application});assert.ok([403,404].includes(denied.status),JSON.stringify(denied));
 const accepted=await request(owner,path,"PATCH",{action:"accept",applicationId:application});assert.equal(accepted.status,200,JSON.stringify(accepted));
 const provenance=await one("select * from private.commercial_job_origins where post_id=$1",[post]);assert.equal(provenance.shop_id,sid);assert.equal(provenance.freelancer_id,freelancer.id);assert.equal(Number(provenance.amount_minor),10000);
 const sameJob=provenance.job_id;
 await q("update public.freelance_jobs set status='Delivered' where id=$1",[sameJob]);
 assert.equal((await request(owner,"/api/commerce/jobs/"+sameJob+"/checkout","POST",{...checkout,expectedAmountMinor:10000})).status,503);
 const jobRelease=await request(a,"/api/admin/commercial-payments","POST",{...draft,scope:"freelancer",commission_bps:600});assert.equal(jobRelease.status,201);
 const recipient=await request(a,"/api/admin/commercial-payments","POST",{action:"recipient",releaseId:jobRelease.data.id,freelancerId:freelancer.id,destination:"ACCT_fixture_alias",evidence:"SYNTHETIC recipient evidence",mobileMoney:false});assert.equal(recipient.status,201,JSON.stringify(recipient));
 const rec=(await one("select id from private.commercial_payment_recipients where freelancer_id=$1",[freelancer.id])).id;
 // Direct fixture inserts represent hypothetical verified-provider results,
 // NOT usage of a real gateway. The browser test verifies finance behavior only.
 const jobRef="sc-"+randomUUID(),jobId=randomUUID();
 await q(`insert into private.commercial_payment_intents(id,reference,request_key,release_id,shop_id,owner_id,provider,kind,job_id,freelancer_id,recipient_id,destination,currency,channel,amount_minor,commission_minor,state,provider_transaction,verified_at)
 values($1,$2,$3,$4,$5,$6,'paystack','freelancer',$7,$8,$9,'ACCT_fixture_alias','GHS','card',10000,600,'verified_review','synthetic-fixture-job',now())`,[jobId,jobRef,randomUUID(),jobRelease.data.id,sid,owner.id,sameJob,freelancer.id,rec]);
 await assert.rejects(q("update public.freelance_jobs set cost=99 where id=$1",[sameJob]),/Payment-bound/);
 await assert.rejects(q("update public.freelance_jobs set status='Paid' where id=$1",[sameJob]),/outstanding/);
 const f=(await request(otherOwner,"/api/commerce/verify")).data.payments;assert.equal(f.length,0);
 assert.equal((await request(owner,"/api/commerce/verify")).data.payments[0].reference,jobRef);
 assert.equal((await request(otherOwner,"/api/commerce/verify","POST",{reference:jobRef,provider:"paystack"})).data.verified,false);
 assert.equal((await request(a,"/api/admin/commercial-payments","POST",{action:"reconcile",reference:jobRef,note:"SYNTHETIC settlement evidence",confirmation:"VERIFIED PROVIDER SETTLEMENT"})).status,200);
 assert.equal((await one("select status from public.freelance_jobs where id=$1",[sameJob])).status,"Paid");
 await assert.rejects(q("delete from public.freelance_jobs where id=$1",[sameJob]),/cannot be deleted/);
 const subRef="sc-"+randomUUID();
 await q(`insert into private.commercial_payment_intents(reference,request_key,release_id,shop_id,owner_id,provider,kind,plan,cycle,period_start,period_end,currency,channel,amount_minor,commission_minor,state,provider_transaction,verified_at)
 values($1,$2,$3,$4,$5,'paystack','subscription','pro','monthly','2026-12-30','2027-01-30','GHS','card',11900,0,'verified_review','synthetic-fixture-subscription',now())`,[subRef,randomUUID(),rel,sid,owner.id]);
 assert.equal((await request(a,"/api/admin/commercial-payments","POST",{action:"reconcile",reference:subRef,note:"SYNTHETIC subscription evidence",confirmation:"VERIFIED PROVIDER SETTLEMENT"})).status,200);
 assert.equal((await one("select plan from public.shops where id=$1",[sid])).plan,"trial");
 assert.equal(Number((await one("select amount_minor from private.subscription_payments where reference=$1",[subRef])).amount_minor),11900);
 assert.equal((await request(a,"/api/admin/commercial-payments","POST",{action:"reconcile",reference:subRef,note:"SYNTHETIC duplicate",confirmation:"VERIFIED PROVIDER SETTLEMENT"})).status,409);
 // No external provider traffic: server preloader rejects any provider
 // attempt and records attempted host. All routes above remain dormant.
 assert.ok(!fs.existsSync("/tmp/commercial-provider-attempt.log")||!fs.readFileSync("/tmp/commercial-provider-attempt.log","utf8").trim(),"Unexpected external provider attempt");
 browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_HEADLESS,args:["--no-sandbox"]});
 const c=await browser.newContext({viewport:{width:390,height:900},serviceWorkers:"block"});await c.route("**/*",r=>new URL(r.request().url()).origin===base.origin?r.continue():r.abort());
 await c.addCookies([{name:"sew_session",value:a.token,url:base.origin,httpOnly:true,sameSite:"Lax"}]);const p=await c.newPage();
 await p.goto(base.origin+"/admin/payment-readiness",{waitUntil:"domcontentloaded",timeout:120000});await p.getByRole("heading",{name:"Company payment release",exact:true}).waitFor({timeout:90000});
 await p.getByText("1. Prepare release and evidence",{exact:true}).click();await p.getByText(/2. Explicit release approval/).click();await p.getByText(/3. Verified freelancer settlement recipients/).click();await p.getByText(/4. Receipt and settlement review/).click();
 assert.equal(await p.getByRole("button",{name:"Enable approved release"}).count(),0);
 for(const w of [390,768,1440]){await p.setViewportSize({width:w,height:900});assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),w+" overflow");await p.screenshot({path:"review-screens/commercial-admin-"+w+".png",fullPage:true,style:"nextjs-portal{visibility:hidden !important}"});}
 await c.close();console.log("Commercial dormant route gates, legacy-key denial, accepted job provenance, cross-tenant denial, immutable job, duplicate receipt, finance review and plan unchanged passed; 3 actual responsive admin screens captured.");
 }finally{await browser?.close();await pg.end();}
})().catch(e=>{console.error(e);process.exitCode=1});
