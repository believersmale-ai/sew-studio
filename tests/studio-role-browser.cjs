const { dismissSeasonalGreeting } = require("./fixture-dismiss-new-year.cjs");
// Run only on the same disposable synthetic production-server fixture as the HTTP role regression.
const assert=require("node:assert/strict"),{randomUUID,randomBytes,createHash}=require("node:crypto"),path=require("node:path"),{createRequire}=require("node:module");
const req=createRequire(path.join(__dirname,"../package.json")), {Pool}=req("pg"),{chromium}=req("playwright");
const base=new URL(process.env.STUDIO_ROLE_TEST_URL), db=new URL(process.env.STUDIO_ROLE_TEST_DB);
assert.equal(base.origin,"http://127.0.0.1:34981");assert.equal(db.hostname,"127.0.0.1");assert.equal(db.port,"54981");
const pool=new Pool({connectionString:db.href});
const Q=(sql,args=[])=>pool.query(sql,args);
const one=async(sql,args=[])=>(await Q(sql,args)).rows[0];
async function main(){
  const shop=(await one("insert into public.shops(name,slug,plan,trial_ends_at) values('Visual Fixture Atelier',$1,'trial',now()+interval '30 days') returning id",[randomUUID()])).id;
  const members={};
  for(const role of ["madam","staff","trainer","trainee"]){
    const id=randomUUID(), email=id+"@example.invalid", token=randomBytes(32).toString("base64url");
    await Q("insert into auth.users(id,email) values($1,$2)",[id,email]);
    await Q("insert into public.profiles(id,email,full_name,role,shop_id,mentor_id,can_access_board,can_access_orders) values($1,$2,$3,$4,$5,$6,$7,false)",[id,email,"Visual "+role,role,shop,role==="trainee"?members.trainer.id:null,role==="trainee"]);
    await Q("insert into private.sessions(token_hash,user_id,active_shop_id,expires_at) values($1,$2,$3,now()+interval '1 day')",[createHash("sha256").update(token).digest("hex"),id,shop]);
    members[role]={id,token};
  }
  for(const role of ["madam","staff","trainer","trainee","unassigned"]){
    const cust=(await one("insert into public.customers(shop_id,name,email) values($1,$2,'visual@example.invalid') returning id",[shop,"Visual "+role+" customer"])).id;
    const order=(await one("insert into public.orders(shop_id,customer_id,garment_design,assigned_staff_id,selling_price,fabric_cost,labour_cost,order_date,delivery_date,status) values($1,$2,$3,$4,500,120,90,now(),now()+interval '2 days','In Production') returning id",[shop,cust,"Visual "+role+" garment",members[role]?.id??null])).id;
    await Q("insert into public.payments(order_id,amount,note) values($1,100,'VISUAL PRIVATE PAYMENT')",[order]);
    if(members[role]) await Q("insert into public.tasks(shop_id,order_id,staff_id,title) values($1,$2,$3,$4)",[shop,order,members[role].id,"Visual "+role+" task"]);
  }
  await Q("insert into public.settings(shop_id,studio_name,overhead_amount) values($1,'Visual Fixture Atelier',12345)",[shop]);
  // The HTTP regression sets global overrides for its synthetic run. Clear only
  // these fixture overrides so this visual run evaluates unmodified role defaults.
  await Q("delete from public.system_role_access");
  const browser=await chromium.launch({headless:true,executablePath:process.env.STUDIO_TEST_CHROMIUM,args:["--no-sandbox","--disable-dev-shm-usage"]});
  try{
    for(const role of ["madam","staff","trainer","trainee"]){
      for(const width of [390,1440]){
        const ctx=await browser.newContext({viewport:{width,height:width===390?844:900},deviceScaleFactor:1,isMobile:width===390,hasTouch:width===390,reducedMotion:"reduce",serviceWorkers:"block"});
        await ctx.addCookies([{name:"sew_session",value:members[role].token,url:base.origin,httpOnly:true,sameSite:"Lax"}]);
        await ctx.route("**/*",route=>new URL(route.request().url()).origin===base.origin?route.continue():route.abort());
        const page=await ctx.newPage();await dismissSeasonalGreeting(page);page.setDefaultTimeout(30000);
        const errors=[];page.on("pageerror",e=>errors.push(e.message));
        const requests=[];page.on("request",r=>requests.push(new URL(r.url()).pathname+new URL(r.url()).search));
        const forbiddenResponses=[];page.on("response",r=>{if(r.status()>=500&&r.url().includes("/api/"))forbiddenResponses.push(r.url()+":"+r.status());});
        try {
          await page.goto(base.origin+"/app");
          if(role==="madam") {await page.locator("[data-workspace-header]").getByRole("heading",{name:"Dashboard",exact:true}).waitFor();await page.locator("[data-dashboard-profit]").waitFor();}
          else if(role==="trainee") await page.getByRole("button",{name:/Visual trainee garment/i}).first().waitFor();
          else await page.getByText("Active orders",{exact:true}).first().waitFor();
          await page.evaluate(()=>document.fonts.ready);
          assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),role+" "+width+" dashboard overflow");
          assert.equal(await page.getByText("Dashboard unavailable",{exact:true}).count(),0);
          if(role==="staff"||role==="trainee"){
            assert.equal(await page.getByText("Visual madam garment",{exact:true}).count(),0);
            assert.equal(await page.locator("[data-dashboard-profit]").count(),0);
          }
          if(role==="trainee"){
            assert.equal(requests.filter(r=>r==="/api/orders").length,0,"Board-only trainee does not request Orders");
            assert.equal(await page.getByText("Visual unassigned garment",{exact:true}).count(),0);
            assert.equal(await page.getByText("No orders assigned yet",{exact:true}).count(),0);
            assert.ok(await page.getByRole("button",{name:/Production board/i}).filter({visible:true}).count()>0);
          }
          if(process.env.STUDIO_ROLE_CAPTURE_DIR)await page.screenshot({path:path.join(process.env.STUDIO_ROLE_CAPTURE_DIR,role+"-"+width+"-dashboard.png")});
          {
            if(role==="trainee")await page.getByRole("button",{name:/^Production board$/i}).filter({visible:true}).first().click();
            else {
            const board=page.getByRole("button",{name:/^(Production board|Board)$/i}).filter({visible:true}).first();
            if(!await board.count()){
              const more=page.getByRole("button",{name:/^Workspace menu$/i}).filter({visible:true}).first();
              await more.click();
            }
            const button=page.getByRole("button",{name:/^(Production board|Board)$/i}).filter({visible:true}).first();
            await button.click();
            }
            await page.getByText("Visual "+role+" garment",{exact:true}).first().waitFor();
            if(role==="staff"||role==="trainee")assert.equal(await page.getByText("Visual madam garment",{exact:true}).count(),0);
            assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),role+" "+width+" board overflow");
            if(role==="trainee"){assert.ok(requests.includes("/api/orders?scope=board"));assert.equal(requests.filter(r=>r==="/api/orders").length,0);}
            if(process.env.STUDIO_ROLE_CAPTURE_DIR)await page.screenshot({path:path.join(process.env.STUDIO_ROLE_CAPTURE_DIR,role+"-"+width+"-board.png")});
          }
          assert.deepEqual(errors,[]);assert.deepEqual(forbiddenResponses,[]);
          console.log("PASS",role,width,"real dashboard and authorized board");
        } catch(e){console.error("FAIL",role,width,await page.locator("body").innerText().catch(()=>""));if(process.env.STUDIO_ROLE_CAPTURE_DIR)await page.screenshot({path:path.join(process.env.STUDIO_ROLE_CAPTURE_DIR,"FAIL-"+role+"-"+width+".png")}).catch(()=>{});throw e;} finally {await ctx.close();}
      }
    }
    // A platform role grant is an alternative explicit grant, not an inferred
    // personal permission. A platform deny still overrides a personal Board grant.
    await Q("insert into public.system_role_access(role,menu_key,can_view,can_edit) values('trainee','orders',true,false),('trainee','board',false,false)");
    const c=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true,serviceWorkers:"block"});
    await c.addCookies([{name:"sew_session",value:members.trainee.token,url:base.origin,httpOnly:true,sameSite:"Lax"}]);
    await c.route("**/*",route=>new URL(route.request().url()).origin===base.origin?route.continue():route.abort());
    const p=await c.newPage();await dismissSeasonalGreeting(p);p.setDefaultTimeout(30000);
    try{
      await p.goto(base.origin+"/app");
      await p.getByRole("button",{name:/Visual trainee garment/i}).first().waitFor();
      assert.equal(await p.getByRole("button",{name:"Production board",exact:true}).count(),0);
      await p.getByRole("button",{name:"All orders",exact:true}).click();
      await p.getByText("Visual trainee garment",{exact:true}).filter({visible:true}).first().waitFor();
      assert.equal(await p.getByText("Visual madam garment",{exact:true}).count(),0);
      assert.equal(await p.getByText("Access not yet granted",{exact:true}).count(),0);
      console.log("PASS trainee platform Orders grant / Board deny, 390px");
    }finally{await c.close();}
  } finally {await browser.close();}
}
main().catch(e=>{console.error(e);process.exitCode=1;}).finally(()=>pool.end());
