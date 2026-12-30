const assert=require("node:assert/strict"),{randomUUID,randomBytes,createHash}=require("node:crypto"),{Pool}=require("pg"),{chromium}=require("playwright");
const db=new URL(process.env.DATABASE_URL),base=new URL(process.env.PLAN_TEST_BASE),internal=process.env.SEW_STUDIO_PLAN_SCOPE_PREVIEW_STUDIO_ID;
assert.equal(db.hostname,"127.0.0.1");assert.equal(db.port,"57719");assert.equal(db.pathname,"/plan_scope_test");assert.equal(base.origin,"http://127.0.0.1:34729");assert.equal(process.env.PLAN_SCOPE_DISPOSABLE,"1");
const pool=new Pool({connectionString:db.href});const q=(s,a=[])=>pool.query(s,a), one=async(s,a=[])=>(await q(s,a)).rows[0]; const hash=s=>createHash("sha256").update(s).digest("hex");
async function member(shop,role){
 const id=randomUUID(),token=randomBytes(32).toString("base64url"),email=id+"@example.invalid";
 await q("insert into auth.users(id,email) values($1,$2)",[id,email]);
 await q("insert into public.profiles(id,email,full_name,role,shop_id) values($1,$2,$3,$4,$5)",[id,email,"Synthetic "+role,role,shop]);
 await q("insert into public.studio_memberships(user_id,shop_id,role,status) values($1,$2,$3,'active') on conflict do nothing",[id,shop,role]);
 await q("insert into private.sessions(token_hash,user_id,active_shop_id,expires_at) values($1,$2,$3,now()+interval '1 day')",[hash(token),id,shop]);return token;
}
async function main(){
 const shops=[internal,...Array.from({length:9},()=>randomUUID())];
 for(let i=0;i<10;i++) await q("insert into public.shops(id,name,slug,plan,trial_ends_at) values($1,$2,$3,$4,now()+interval '30 days')",[shops[i],"Synthetic fixture "+i,"test-"+i,i===0?"trial":i<=5?"pro":"trial"]);
 for(let i=0;i<6;i++) await q("insert into private.subscription_payments(shop_id,plan,amount_minor,currency,reference,paid_at,period_start,period_end,recorded_by) values($1,'pro',$2,'GHS',$3,now(),current_date,current_date+30,'synthetic')",[shops[i],i===0?99999:1000,"test-"+i]);
 await q("insert into private.subscription_payments(shop_id,plan,amount_minor,currency,reference,paid_at,period_start,period_end,recorded_by) values($1,'academy',200,'GHS','academy-test',now(),current_date,current_date+30,'synthetic')",[internal]);
 const owner=await member(internal,"madam"), staff=await member(internal,"staff"),other=await member(shops[1],"madam");
 const passwordHash="synthetic-session-only-not-for-login",factor=randomUUID(),businessToken=randomBytes(32).toString("base64url");
 const account=await one("insert into private.business_accounts(email,display_name,status,activated_at,independent_password_hash,independent_factor_version,independent_factor_secret) values('plan-fixture@example.invalid','Synthetic CEO','active',now(),$1,$2,'fixture-not-used') returning user_id,membership_version",[passwordHash,factor]);
 await q("insert into private.business_sessions(token_hash,account_id,membership_version,credential_sha,studio_mfa_version,factor_kind,expires_at) values($1,$2,$3,$4,$5,'independent',now()+interval '1 day')",[hash(businessToken),account.user_id,account.membership_version,hash(passwordHash),factor]);
 const snapshot=await one("select count(*)::int total,count(*) filter(where plan='trial')::int trial from shops");
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_HEADLESS,args:["--no-sandbox","--disable-dev-shm-usage"]});
 const ctx=async(token,name="sew_session",width=390)=>{const c=await browser.newContext({viewport:{width,height:width===390?844:1000},serviceWorkers:"block"});if(token)await c.addCookies([{name,value:token,url:base.origin,httpOnly:true,sameSite:"Lax"}]);await c.route("**/*",r=>new URL(r.request().url()).origin===base.origin?r.continue():r.abort());return c;};
 try{
  for(const width of (process.env.PLAN_TEST_HTTP_ONLY==="1"?[]:[390,768,1440])){
   const c=await ctx(owner,"sew_session",width),p=await c.newPage(),errors=[];p.on("pageerror",e=>errors.push(e.message));
   await p.goto(base.origin+"/app/plan-scope",{waitUntil:"domcontentloaded",timeout:120000});
   await p.getByRole("heading",{name:"Explore proposed plans"}).waitFor({timeout:120000}); await p.waitForLoadState("networkidle").catch(()=>{});
   for(const tier of ["Free","Starter","Pro","Enterprise"]){const choice=p.getByRole("button",{name:new RegExp(tier,"i")}).first(); const heading=p.getByRole("heading",{name:tier+" · Proposed features"}); for(let attempt=0;attempt<5;attempt++){await choice.click();if(await heading.isVisible())break;await p.waitForTimeout(500);} await heading.waitFor({timeout:5000}).catch(async e=>{console.error("hydration errors",errors,"body",(await p.locator("body").innerText()).slice(0,800));throw e;});assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));}
   assert.deepEqual(errors,[]);if(process.env.PLAN_CAPTURE_DIR)await p.screenshot({path:process.env.PLAN_CAPTURE_DIR+"/owner-"+width+".png"});
   const resp=await p.request.get(base.origin+"/api/auth/me");assert.equal(resp.status(),200);assert.ok((await resp.json()).user,"studio auth still usable");
   await c.close();console.log("PASS actual owner simulation, all four selections, "+width+" no overflow; studio session intact");
  }
  const ceo=await ctx(businessToken,"sew_business_session",1440),p=await ceo.newPage();const resp=await p.request.get(base.origin+"/api/business/overview");assert.equal(resp.status(),200);const data=await resp.json();assert.deepEqual(data.studios,{total:9,active:9,current_trials:4,assigned_paid:5});assert.equal(data.recordedRevenue[0].current_minor,"5200");
  assert.equal(data.trialConversion,null);assert.equal(data.revenueGrowth,null);assert.equal((await p.request.get(base.origin+"/api/business/report")).status(),200);
  console.log("PASS CEO API actual DB 10 retained / 9 counted, revenue and report correct");
  await p.goto(base.origin+"/management/plan-scope",{waitUntil:"domcontentloaded",timeout:120000});await p.getByRole("heading",{name:"Proposed plan scope"}).waitFor({timeout:120000});
  if(process.env.PLAN_CAPTURE_DIR)await p.screenshot({path:process.env.PLAN_CAPTURE_DIR+"/management-authenticated-1440.png"});
  assert.deepEqual(await one("select count(*)::int total,count(*) filter(where plan='trial')::int trial from shops"),snapshot);assert.equal(snapshot.total,10);
  console.log("PASS CEO authenticated aggregation: 10 fixture studios retained, 9 counted; 99999 internal subscription excluded, 200 Academy kept; report works; conversion/growth remain unavailable");
  await ceo.close();
  for (const [who,t] of [["unauthenticated",null],["same-studio staff",staff],["other studio owner",other]]) {
   const c=await ctx(t); const r=await c.request.get(base.origin+"/app/plan-scope");
   const body=await r.text();
   assert.ok(!body.includes("Explore proposed plans"),who+" leaked protected scope");
   assert.ok(r.status()===404||/Page not found|NEXT_HTTP_ERROR_FALLBACK;404|not-found|NEXT_NOT_FOUND/.test(body),who+" expected denied result, got "+r.status());
   console.log("PASS denied",who,r.status()); await c.close();
  }

 }finally{await browser.close();}
}
main().catch(e=>{console.error(e);process.exitCode=1}).finally(()=>pool.end());
