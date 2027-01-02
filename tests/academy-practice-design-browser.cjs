const { dismissSeasonalGreeting } = require("./fixture-dismiss-new-year.cjs");
// Real Studio shell, synthetic Academy accounts/API. Never sends real records.
const assert=require("node:assert/strict"),{chromium}=require("playwright"),{randomUUID}=require("node:crypto");
const base=new URL(process.env.STUDIO_TEST_URL||"http://127.0.0.1:3240");assert.equal(base.hostname,"127.0.0.1");
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.STUDIO_TEST_CHROMIUM||undefined,args:["--no-sandbox"]});
 try{
  for(const [role,width] of [["trainer",1440],["trainee",390]]){
   const shopId=randomUUID(),id=randomUUID(),page=await browser.newPage({viewport:{width,height:900},reducedMotion:"reduce",serviceWorkers:"block"});await dismissSeasonalGreeting(page);
   page.setDefaultTimeout(15000);
   page.on("pageerror",err=>console.error("Fixture browser:",err.message));
   const user={id,role,fullName:"Practice "+role,email:role+"@example.invalid",shopId,shop:{id:shopId,name:"Sample Academy",currency:"GHS",plan:"enterprise"}};
   const enabled={dashboard:true,curriculum:true,progress:true,portfolio:true,tasks:true,webinars:true},access=Object.fromEntries(Object.keys(enabled).map(k=>[k,{view:true,edit:true}]));
   const fixtures={"/api/auth/me":{user},"/api/menu-settings":{enabled,modes:{curriculum:"available"}},"/api/role-access":{role,access},"/api/platform-settings":{},"/api/settings":{currency:"GHS"},"/api/dashboard":{orders:[],payments:[],fittings:[],tasks:[],users:[],customers:[]},"/api/plan":{plan:"enterprise"}};
   let design=null,editing=false,liveRequests=0;
   await page.route("**/*",async route=>{
    const req=route.request(),url=new URL(req.url());if(url.origin!==base.origin)return route.abort();
    if(url.pathname==="/api/academy/practice-designs"){
     if(req.method()==="PUT"){
      const b=JSON.parse(req.postData());assert.equal(b.studioId,shopId);assert.equal(b.linkedOrderId,null);
      assert.equal(b.document.measurements.bodyCm.bust,91.4);assert.equal(b.document.measurements.finishedCm.length,109.2);
      design={id:b.id,revision:randomUUID(),linkedOrderId:null,document:b.document,updatedAt:new Date().toISOString(),access:"own",kind:role==="trainer"?"exercise":"practice",state:"draft",feedback:""};
      return route.fulfill({json:{studioId:shopId,design,writable:true}});
     }
     if(req.method()==="PATCH"){
      const b=JSON.parse(req.postData());assert.equal(b.revision,design.revision);assert.equal(b.action,role==="trainer"?"publish":"submit");
      design={...design,revision:randomUUID(),state:role==="trainer"?"published":"submitted"};return route.fulfill({json:{ok:true}});
     }
     if(url.searchParams.has("id"))return route.fulfill({json:{studioId:shopId,design,writable:true}});
     return route.fulfill({json:{studioId:shopId,designs:design?[{...design,hasFabric:false}]:[],counts:[],hasMore:false,writable:true}});
    }
    if(editing&&(/^\/api\/(orders|customers|measurements|design-plans)(\/|$)/.test(url.pathname)))liveRequests++;
    if(!["GET","HEAD"].includes(req.method()))return route.abort();
    if(url.pathname.startsWith("/api/"))return route.fulfill({json:fixtures[url.pathname]??[]});
    return route.continue();
   });
   await page.goto(new URL("/app",base).href);
   await page.getByRole("navigation",{name:width<768?"Primary mobile navigation":"Primary",exact:true}).waitFor();
   const primary=page.getByRole("navigation",{name:width<768?"Primary mobile navigation":"Primary",exact:true});
   const direct=primary.locator("[data-nav-destination=curriculum]");
   if(await direct.count())await direct.click();
   else {
    await page.getByRole("button",{name:"Workspace menu",exact:true}).click();
    await page.getByRole("navigation",{name:"Workspace destinations",exact:true}).locator("[data-nav-destination=curriculum]").click();
   }
   await page.getByRole("button",{name:"Open practice planner",exact:true}).waitFor();
   editing=true;
   await page.getByRole("button",{name:"Open practice planner",exact:true}).click();
   await page.getByRole("button",{name:role==="trainer"?"New exercise":"New design",exact:false}).first().click();
   await page.getByRole("textbox",{name:"Design name"}).fill("Example practice garment");
   await page.getByRole("combobox",{name:"Choose garment outline",exact:true}).selectOption("wrap");
   await page.getByRole("spinbutton",{name:"Bust girth (in)",exact:true}).fill("36");
   await page.getByRole("spinbutton",{name:"Garment length (in)",exact:true}).fill("43");
   assert.equal(await page.getByText("Linked order",{exact:true}).count(),0);
   assert.equal(await page.getByRole("button",{name:"Copy confirmed customer measurements"}).count(),0);
   const canvas=page.getByRole("img",{name:"front drawing canvas"});
   assert.equal(await canvas.getByText(/Bust|Waist|43/).count(),0);
   await page.getByRole("button",{name:"Save draft",exact:false}).click();
   await page.getByText("Practice design saved.",{exact:true}).waitFor();
   page.once("dialog",d=>d.accept());
   await page.getByRole("button",{name:role==="trainer"?"Publish exercise":"Submit to trainer",exact:true}).click();
   await page.getByText(role==="trainer"?"Published exercise":"Submitted",{exact:true}).waitFor();
   assert.equal(await page.getByRole("button",{name:"Save draft",exact:false}).count(),0);
   assert.equal(liveRequests,0,"No live order, customer or owner-design endpoints fetched");
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
   console.log(role+" "+width+"px: Academy navigation, separated measurements, practice save and "+design.state+" verified");
   await page.close();
  }
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
