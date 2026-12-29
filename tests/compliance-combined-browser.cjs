// Full migrated, disposable loopback database only. Browser tests real session,
// proxy, route and DB authorization, NOT a mocked admin login or production data.
const assert=require("node:assert/strict"),{chromium}=require("playwright"),{Pool}=require("pg"),{randomUUID,randomBytes,createHash}=require("node:crypto");
const url=new URL(process.env.COMBINED_COMPLIANCE_FIXTURE_DB||"");assert.equal(url.hostname,"127.0.0.1");assert.equal(url.pathname,"/combined_compliance_fixture");
const base=new URL(process.env.STUDIO_TEST_URL||"http://127.0.0.1:3299");assert.equal(base.hostname,"127.0.0.1");
const pool=new Pool({connectionString:url.href}),hash=v=>createHash("sha256").update(v).digest("hex"),adminOrigin={"Origin":"https://sewsiness.com","Sec-Fetch-Site":"same-origin","Content-Type":"application/json"};
const uid=()=>randomUUID(),token=()=>randomBytes(32).toString("base64url");
async function identity(label){const id=uid(),secret=token(),email=label+"-"+id+"@example.invalid";await pool.query("insert into auth.users(id,email) values($1,$2)",[id,email]);await pool.query("insert into private.sessions(token_hash,user_id,expires_at) values($1,$2,now()+interval '1 hour')",[hash(secret),id]);return{id,secret,email};}
async function admin(label,isSuper,areas,grant){const a=await identity(label);await pool.query("insert into public.system_admins(id,email,full_name,is_super,areas) values($1,$2,$3,$4,$5)",[a.id,a.email,"Synthetic "+label,isSuper,areas]);if(grant)await pool.query("insert into private.data_protection_reviewer_grants(admin_id,review_requests,review_retention) values($1,$2,$3)",[a.id,grant[0],grant[1]]);return a;}
async function studio(label,role){const a=await identity(label),shop=uid(),customer=uid();await pool.query("insert into public.shops(id,name,slug,plan,trial_ends_at,created_at) values($1,$2,$3,'trial',now()-interval '1 day',now()-interval '4 months')",[shop,"Synthetic "+label,shop]);await pool.query("insert into public.profiles(id,email,full_name,role,shop_id) values($1,$2,$3,$4,$5)",[a.id,a.email,"Synthetic member",role,shop]);await pool.query("insert into public.customers(id,shop_id,name,email) values($1,$2,'Synthetic fixture customer','fixture-contact@example.invalid')",[customer,shop]);return {...a,shop,customer};}
async function contextFor(browser,identity,width=390){const context=await browser.newContext({viewport:{width,height:900},serviceWorkers:"block",reducedMotion:"reduce"});await context.route("**/*",r=>new URL(r.request().url()).origin===base.origin?r.continue():r.abort());if(identity)await context.addCookies([{name:"sew_session",value:identity.secret,url:base.origin,httpOnly:true,sameSite:"Lax"}]);return context;}
async function api(c,path,method="GET",data){return c.request.fetch(new URL(path,base).href,{method,headers:adminOrigin,...(data===undefined?{}:{data})});}
(async()=>{const browser=await chromium.launch({headless:true,executablePath:process.env.STUDIO_TEST_CHROMIUM,args:["--no-sandbox"]});try{
 const sup=await admin("super",true,[],null),reviewer=await admin("reviewer",false,["compliance"],[true,true]),noGrant=await admin("no-grant",false,["compliance"],null),noArea=await admin("no-area",false,["website"],[true,true]),queueOnly=await admin("queue-only",false,["compliance"],[true,false]);
 const owner=await studio("expired-owner","madam"),staff=await studio("expired-staff","staff"),foreign=await studio("foreign-owner","madam");
 // Privacy mutations remain available after trial expiry; ordinary changes do not.
 const c=await contextFor(browser,owner),path="/api/customers/"+owner.customer+"/privacy",scope=hash("customer-privacy:"+owner.id+":"+owner.shop+":"+owner.customer);
 let r=await api(c,path);assert.equal(r.status(),200,await r.text());assert.equal((await r.json()).scope,scope);
 const notice={action:"record-notice",scope,expectedRevision:null,confirmed:true,noticeVersion:"2026-12-26.1",authority:"customer_service_request"};
 r=await api(c,path,"POST",notice);assert.equal(r.status(),200,await r.text());const n=(await r.json()).notice;assert.equal(n.decision,"recorded");
 r=await api(c,path,"POST",{action:"grant-marketing",scope,expectedRevision:null,confirmed:true,noticeVersion:"2026-12-26.1",noticeRevision:n.revision,purpose:"email_marketing",evidence:"customer_verbal",adultCustomerConfirmed:true});assert.equal(r.status(),200,await r.text());const grant=(await r.json()).marketing.email_marketing;assert.equal(grant.decision,"granted");
 const withdraw={action:"withdraw-marketing",scope,expectedRevision:grant.revision,confirmed:true,purpose:"email_marketing"};
 assert.equal((await api(c,path,"POST",withdraw)).status(),400);assert.equal((await api(c,path,"DELETE",{...notice})).status(),400);
 r=await api(c,path,"DELETE",withdraw);assert.equal(r.status(),200,await r.text());assert.equal((await r.json()).marketing.email_marketing.decision,"withdrawn");
 for(const [route,method,data] of [[path,"PATCH",{}],["/api/customers/"+owner.customer,"PATCH",{name:"Must not change"}],["/api/customers","POST",{name:"Must not add"}],["/api/orders","POST",{}]]){const x=await api(c,route,method,data);assert.equal(x.status(),403,route+" "+await x.text());assert.equal((await x.json()).code,"PLAN_VIEW_ONLY");}
 assert.equal((await api(c,"/api/customers/"+foreign.customer+"/privacy")).status(),404);
 assert.equal((await api(c,"/api/customers/"+foreign.customer+"/privacy","DELETE",withdraw)).status(),409);
 assert.equal((await api(c,"/api/customers/"+foreign.customer+"/privacy","DELETE",{...withdraw,scope:hash("customer-privacy:"+owner.id+":"+owner.shop+":"+foreign.customer),expectedRevision:null})).status(),404);
 const self={scope:hash("privacy-rights:"+owner.id+":"+owner.shop),subject:"self",type:"access",category:"account_profile",confirm:true};
 r=await api(c,"/api/auth/privacy-rights","POST",self);assert.equal(r.status(),200,await r.text());const record=(await r.json()).request;
 assert.equal((await pool.query("select name from public.customers where id=$1",[owner.customer])).rows[0].name,"Synthetic fixture customer");
 await c.close();
 const staffCtx=await contextFor(browser,staff);assert.equal((await api(staffCtx,"/api/customers/"+staff.customer+"/privacy","DELETE",{...withdraw,scope:hash("customer-privacy:"+staff.id+":"+staff.shop+":"+staff.customer)})).status(),403);await staffCtx.close();
 const anon=await contextFor(browser,null);assert.equal((await api(anon,"/api/admin/compliance")).status(),401);assert.equal((await api(anon,"/api/auth/privacy-rights")).status(),401);await anon.close();
 // Separate area and fresh reviewer grants required, even if super.
 for(const a of [sup,noGrant,noArea]){const cx=await contextFor(browser,a);assert.equal((await api(cx,"/api/admin/privacy-rights")).status(),403);assert.equal((await api(cx,"/api/admin/privacy-retention")).status(),403);await cx.close();}
 const qx=await contextFor(browser,queueOnly);assert.equal((await api(qx,"/api/admin/privacy-rights")).status(),200);assert.equal((await api(qx,"/api/admin/privacy-retention")).status(),403);await qx.close();
 for(const width of [390,1440]){
  const sc=await contextFor(browser,sup,width),sp=await sc.newPage();await sp.goto(new URL("/admin/compliance",base).href);await sp.getByRole("heading",{name:"Data protection & compliance"}).waitFor();await sp.getByText("Not yet verified",{exact:true}).first().waitFor();await sp.getByRole("button",{name:"Audit & evidence",exact:true}).click();await sp.getByRole("link",{name:"Open restricted data rights and retention review"}).waitFor();
  assert.ok(await sp.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));if(process.env.COMBINED_CAPTURE_DIR)await sp.screenshot({path:process.env.COMBINED_CAPTURE_DIR+"/combined-governance-"+width+".png",fullPage:true});await sc.close();
  const dc=await contextFor(browser,reviewer,width),dp=await dc.newPage();assert.equal((await api(dc,"/api/admin/compliance")).status(),403);const q=await api(dc,"/api/admin/privacy-rights");assert.equal(q.status(),200,await q.text());const queue=await q.json();assert.equal(queue.requests.length,1);assert.equal(queue.requests[0].id,record.id);assert.doesNotMatch(JSON.stringify(queue),new RegExp(owner.id+"|"+owner.shop+"|fixture-contact"));
  await dp.goto(new URL("/admin/privacy-rights",base).href);await dp.getByRole("heading",{name:"Privacy rights and retention",exact:true}).waitFor();await dp.getByText("Reference "+record.id).waitFor();await dp.getByText("Active category holds",{exact:true}).waitFor();assert.ok(await dp.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
  if(process.env.COMBINED_CAPTURE_DIR)await dp.screenshot({path:process.env.COMBINED_CAPTURE_DIR+"/combined-rights-"+width+".png",fullPage:true});
  await dp.getByRole("button",{name:"Manage platform"}).click();assert.equal(await dp.getByRole("link",{name:/Data protection & compliance/}).count(),0);await dp.getByRole("link",{name:/Data rights review/}).waitFor();await dc.close();
  console.log(width+"px: real migrated fixture server, super governance, delegated rights review, no cross-tenant PII, responsive");
 }
 // Revocation takes effect immediately with existing same session.
 await pool.query("update private.data_protection_reviewer_grants set revoked_at=now() where admin_id=$1",[reviewer.id]);const rc=await contextFor(browser,reviewer);assert.equal((await api(rc,"/api/admin/privacy-rights")).status(),403);assert.equal((await api(rc,"/api/admin/privacy-retention")).status(),403);await rc.close();
 await pool.query("update public.studio_memberships set status='removed',removed_at=now() where user_id=$1 and shop_id=$2",[owner.id,owner.shop]);const mc=await contextFor(browser,owner);assert.ok([401,403].includes((await api(mc,path,"DELETE",withdraw)).status()));await mc.close();
 console.log("Expired trial privacy POST/DELETE+rights accessible; unrelated write, foreign customer, staff, revoked membership/grant and super-without-grant all denied.");
 }finally{await browser.close();await pool.end()}
})().catch(e=>{console.error(e);process.exitCode=1});
