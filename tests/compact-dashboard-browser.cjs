const { dismissSeasonalGreeting } = require("./fixture-dismiss-new-year.cjs");
const assert = require("node:assert/strict");
const {chromium}=require("playwright");
const base=new URL(process.env.STUDIO_TEST_URL||"http://127.0.0.1:3251");
assert.equal(base.hostname,"127.0.0.1");
const before=false;
(async()=>{
const browser=await chromium.launch({headless:true,executablePath:process.env.STUDIO_TEST_CHROMIUM,args:["--no-sandbox"]});
try{
 for(const [width,height] of [[320,700],[390,780],[768,850],[1440,900]]){
  const phone=width<768;
  const page=await browser.newPage({viewport:{width,height},deviceScaleFactor:2,isMobile:phone,hasTouch:phone,reducedMotion:"reduce",serviceWorkers:"block"});await dismissSeasonalGreeting(page);
  try{
   const voiceEnabled=(process.env.STUDIO_VOICE_NAV_ENABLED??process.env.NEXT_PUBLIC_STUDIO_VOICE_NAV_ENABLED)==="true";
   if(voiceEnabled)await page.addInitScript(()=>{
     window.SpeechRecognition=undefined;
     if(window.speechSynthesis){window.speechSynthesis.getVoices=()=>[];window.speechSynthesis.speak=()=>{throw Error("Unexpected speech")};window.speechSynthesis.cancel=()=>{};}
   });
   const studioName=width===320?"A Long Example Studio Name":"Example Atelier";
   const user={id:"fixture-owner",role:"madam",fullName:"Sample Owner",email:"owner@example.invalid",shopId:"synthetic-studio",shop:{id:"synthetic-studio",name:studioName,currency:"GHS",plan:"enterprise"}};
   const customer={id:"fixture-customer",name:"Sample customer",phone:"",email:""};
   const month=new Date().toISOString().slice(0,7);
   const order={id:"sample-order",garmentDesign:"Sample garment",customer,status:"In Production",createdAt:month+"-01T10:00:00Z",orderDate:month+"-01",deliveryDate:new Date(Date.now()-3*86400000).toISOString().slice(0,10),sellingPrice:1500,fabricCost:300,labourCost:150,otherCost:50,overheadAmountSnapshot:100,payments:[]};
   const second={...order,id:"sample-order-2",garmentDesign:"Sample evening dress",status:"Completed",sellingPrice:1200};
   const missing={...order,id:"sample-order-3",garmentDesign:"Sample future design",status:"Confirmed",deliveryDate:new Date(Date.now()+2*86400000).toISOString().slice(0,10),sellingPrice:700,fabricCost:0,labourCost:0,otherCost:0,overheadAmountSnapshot:0};
   const settings={currency:"GHS",studioName};
   const keys=["dashboard","orders","payments","customers","board","fittings","tasks","team","settings","costing","quote","style-assist","messages","projection","assets","contacts","asset-register","accra-runs","community","curriculum","webinars","progress","portfolio","certificate"];
   const enabled=Object.fromEntries(keys.map(k=>[k,true]));
   const access=Object.fromEntries(keys.map(k=>[k,{view:true,edit:true}]));
   const fixtures={"/api/auth/me":{user},"/api/menu-settings":enabled,"/api/role-access":{role:"madam",access},"/api/dashboard":{orders:[order,second,missing],payments:[],fittings:[],tasks:[],users:[],customers:[customer],settings,styleConcepts:[]},"/api/settings":settings,"/api/platform-settings":{},"/api/orders":[order,second,missing],"/api/customers":[customer],"/api/plan":{plan:"enterprise"}};
   await page.route("**/*",async route=>{
     const req=route.request(),url=new URL(req.url());
     if(url.origin!==base.origin||!["GET","HEAD"].includes(req.method()))return route.abort();
     if(!url.pathname.startsWith("/api/"))return route.continue();
     return route.fulfill({json:fixtures[url.pathname]??[]});
   });
   await page.goto(new URL("/app",base).href);
   const header=page.locator("[data-workspace-header]");
   const dashboard=page.locator(".atelier-home-dashboard");
   const quick=dashboard.getByRole("region",{name:"Quick actions"});
   const profit=dashboard.locator("[data-dashboard-profit]");
   await dashboard.waitFor();await quick.getByRole("button",{name:"New order",exact:true}).waitFor();
   const voice=page.getByRole("region",{name:"Studio voice navigation"});
   if(voiceEnabled){
     await voice.waitFor();
     const toggle=voice.getByRole("button",{name:/Ask Sewsiness/});
     assert.equal(await toggle.getAttribute("aria-expanded"),"false");
     const target=await toggle.boundingBox();assert.ok(target.width>=44&&target.height>=44);
   }
   if(!voiceEnabled)assert.equal(await voice.count(),0);
   await page.evaluate(()=>document.fonts.ready);
   await page.waitForFunction(()=>!Array.from(document.querySelectorAll("[data-workspace-header] img")).some(x=>!x.complete||!x.naturalWidth));
   const metrics=await page.evaluate(()=>{
     const rect=s=>{const e=document.querySelector(s);if(!e)return null;const r=e.getBoundingClientRect();return {x:r.x,y:r.y,w:r.width,h:r.height,bottom:r.bottom};};
     return {voice:rect("section[aria-label='Studio voice navigation']"),header:rect("[data-workspace-header]"),masthead:rect("[data-workspace-masthead]"),money:rect(".atelier-home-money"),quick:rect("section[aria-labelledby='home-quick-heading']"),nav:rect("[data-workspace-bottom-nav]"),screen:rect(".atelier-home-dashboard"),width:document.documentElement.scrollWidth,viewport:innerWidth};
   });
   assert.ok(metrics.width<=width+1,"no horizontal overflow");
   assert.equal(await header.getByRole("heading",{name:"Dashboard",exact:true}).count(),1);
   assert.ok(await profit.isVisible());
   const details=dashboard.getByRole("button",{name:/Profit calculation details/});
   const warning=dashboard.getByRole("button",{name:/1 booked order needs costing/});
   assert.ok(await warning.isVisible());
   assert.equal(await dashboard.locator("[data-dashboard-money-summary] > div").count(),3);
   assert.equal(await dashboard.getByText("Based on order dates in Ghana time.",{exact:false}).count(),0);
   await details.focus();await page.keyboard.press("Enter");
   const profitDialog=page.getByRole("dialog",{name:/Profit \/ loss/});await profitDialog.waitFor();
   for(const label of ["Booked sales","Costed sales","Recorded costs","Based on order dates in Ghana time","booked order needs costing"])assert.ok(await profitDialog.getByText(label,{exact:false}).first().isVisible(),label);
   await page.keyboard.press("Escape");await profitDialog.waitFor({state:"hidden"});
   const disclosure=dashboard.locator(".atelier-home-urgent-more");
   assert.equal(await disclosure.getAttribute("open"),null);
   await disclosure.locator("summary").click();
   assert.ok(await disclosure.getByRole("button",{name:/Sample future design/}).isVisible());
   await disclosure.locator("summary").click();
   for(const label of ["New order","Add customer","Take measurement","Record payment"])assert.ok(await quick.getByRole("button",{name:label,exact:true}).isVisible(),label);
   if(process.env.DASHBOARD_CAPTURE_DIR)await page.screenshot({path:process.env.DASHBOARD_CAPTURE_DIR+"/"+width+".png",fullPage:false});
   if(!before&&phone){
     assert.ok(metrics.masthead.h<=66,"compact masthead");
     assert.ok(metrics.money.h<=220,"compact profit section keeps all details");
     assert.ok(metrics.quick.y<metrics.nav.y,"quick actions appear above dock");
     if(voiceEnabled){
       assert.ok(metrics.voice&&metrics.voice.h<=48,"closed assistant is a compact in-flow strip");
       assert.ok(metrics.voice.bottom<=metrics.screen.y+1,"voice strip does not overlap dashboard");
       assert.ok(metrics.quick.bottom-(metrics.voice.bottom-metrics.header.bottom)<=metrics.nav.y+48,"dashboard remains compact accounting for the assistant strip");
       await quick.scrollIntoViewIfNeeded();
       await page.evaluate(()=>window.scrollBy(0,Math.max(0,document.querySelector("section[aria-labelledby='home-quick-heading']").getBoundingClientRect().bottom-document.querySelector("[data-workspace-bottom-nav]").getBoundingClientRect().top+8)));
       assert.ok((await quick.boundingBox()).y+(await quick.boundingBox()).height<=(await page.locator("[data-workspace-bottom-nav]").boundingBox()).y+1,"all quick actions accessible clear of dock");
       await page.evaluate(()=>window.scrollTo(0,0));
     }else assert.ok(metrics.quick.bottom<=metrics.nav.y+48,"quick actions fit or require minimal scroll with two urgent orders");
     for(const btn of await quick.getByRole("button").all()){const b=await btn.boundingBox();assert.ok(b.width>=44&&b.height>=44);}
     const logo=header.getByRole("img",{name:"Sewsiness",exact:true}),title=header.getByRole("heading",{name:"Dashboard",exact:true}),bell=header.getByRole("button",{name:/Notifications/}),account=header.getByRole("button",{name:"Account menu"});
     for(const btn of await dashboard.locator("[data-dashboard-money-summary] button").all()){
       const b=await btn.boundingBox();assert.ok(b.width>=44&&b.height>=44,"supporting amount keeps full-cell touch area");
     }
     const menu=header.getByRole("button",{name:"Workspace menu",exact:true});
     const [m,a,b,c,d]=await Promise.all([menu.boundingBox(),logo.boundingBox(),title.boundingBox(),bell.boundingBox(),account.boundingBox()]);
     assert.ok(m.width>=44&&m.height>=44,"workspace menu has its own accessible target");
     // Approved five-element masthead uses a 55–82px wordmark, preserving its aspect ratio.
     assert.ok(a.width>=55&&m.x>=0&&m.x+m.width<=a.x&&a.x+a.width<=b.x&&b.x+b.width<=c.x&&c.x+c.width<=d.x&&d.x+d.width<=width,JSON.stringify({m,a,b,c,d,width}));
     assert.ok(c.width>=44&&c.height>=44&&d.width>=44&&d.height>=44);
     // Emulate a 24px viewport-exposed inset, independent of the OS status
     // bar. Wait for CSS recalculation before measuring the one offset.
     await header.evaluate(el=>el.style.setProperty("--dashboard-safe-top","24px"));
     await page.waitForFunction(()=>getComputedStyle(document.querySelector("[data-workspace-header]")).paddingTop==="24px");
     const inset=await header.evaluate(el=>{const h=el.getBoundingClientRect(),m=el.querySelector("[data-workspace-masthead]").getBoundingClientRect();return {gap:m.top-h.top,h:h.height-m.height};});
     assert.equal(inset.gap,24,JSON.stringify(inset));assert.equal(inset.h,24,JSON.stringify(inset));
     await header.evaluate(el=>el.style.removeProperty("--dashboard-safe-top"));
     await page.evaluate(()=>window.scrollTo(0,document.documentElement.scrollHeight));
     const last=dashboard.locator("[data-dashboard-active-orders] > button").last();
     await last.waitFor();
     const lastBox=await last.boundingBox();const dock=await page.locator("[data-workspace-bottom-nav]").boundingBox();
     assert.ok(lastBox.y+lastBox.height<=dock.y,"last record is clear of fixed navigation");
     await page.evaluate(()=>window.scrollTo(0,0));
   }
   if(!before){
     await quick.getByRole("button",{name:"Record payment",exact:true}).click();
     const dialog=page.getByRole("dialog",{name:"Record payment"});await dialog.waitFor();
     await page.keyboard.press("Escape");await dialog.waitFor({state:"hidden"});
     const finance=dashboard.getByRole("button",{name:"Finance",exact:true});
     await finance.click();
     await header.getByRole("heading",{name:"Finance",exact:true}).waitFor();
     if(width===390){
       // All booked sales equal costed sales, so omit only the duplicate
       // surface metric; the complete amounts remain in the details.
       fixtures["/api/dashboard"].orders=[order,second];
       fixtures["/api/orders"]=[order,second];
       await page.goto(new URL("/app",base).href);
       await dashboard.locator("[data-dashboard-money-summary][data-metric-count='2']").waitFor();
       assert.equal(await dashboard.locator("[data-dashboard-money-summary] > div").count(),2);
       await dashboard.getByRole("button",{name:"Profit calculation details",exact:true}).click();
       await profitDialog.getByText("Costed sales",{exact:true}).waitFor();
       await page.keyboard.press("Escape");await profitDialog.waitFor({state:"hidden"});
       await page.evaluate(()=>document.documentElement.style.fontSize="125%");
       assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),"no horizontal overflow with larger text");
       await page.evaluate(()=>document.documentElement.style.removeProperty("font-size"));
     }
   }
   console.log(width+"px "+JSON.stringify(metrics));
  }finally{await page.close()}
 }
}finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
