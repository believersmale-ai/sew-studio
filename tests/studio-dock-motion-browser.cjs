const assert=require("node:assert/strict"),{chromium}=require("playwright"),path=require("node:path");
const base=new URL(process.env.STUDIO_TEST_URL||"http://127.0.0.1:34971"), mode=process.env.NAV_STAGE||"proposed";
assert.equal(base.hostname,"127.0.0.1");
const capture=process.env.NAV_CAPTURE_DIR;
const keys=["dashboard","customers","messages","orders","board","fittings","tasks","style-assist","quote","payments","costing","projection","accra-runs","assets","contacts","asset-register","ready-to-wear","team","community","curriculum","webinars","progress","portfolio","certificate","settings","studio-sop","about-studio","staff-workspaces","profile","my-jobs"];
const ownerDest=["dashboard","customers","orders","board","fittings"];
// CSS matrices can differ by a few last-place digits while a transition settles.
function assertDockTransform(value, scale) {
 const match=/^matrix\(([^)]+)\)$/.exec(value);
 assert.ok(match,"Expected a 2D transform matrix: "+value);
 const matrix=match[1].split(",").map(Number);
 const expected=[scale,0,0,scale,0,-8];
 assert.equal(matrix.length,expected.length);
 for(let i=0;i<expected.length;i++)assert.ok(Math.abs(matrix[i]-expected[i])<0.001,"Unexpected dock transform: "+value);
}

(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.STUDIO_TEST_CHROMIUM,args:["--no-sandbox","--disable-dev-shm-usage","--disable-gpu"]});
 try{
  for(const width of mode==="proposed"?[320,390,768,1023,1440]:[390]){
   for(const role of mode==="proposed"&&width===390?["madam","freelancer","trainee"]:["madam"]){
    const ctx=await browser.newContext({viewport:{width,height:width===768?1024:850},deviceScaleFactor:1,isMobile:width<1024,hasTouch:width<1024,serviceWorkers:"block",reducedMotion:"no-preference"});
    const page=await ctx.newPage();page.setDefaultTimeout(15000);
    await page.addInitScript(()=>{window.SpeechRecognition=undefined;if(window.speechSynthesis){window.speechSynthesis.getVoices=()=>[];window.speechSynthesis.speak=()=>{throw Error("Unexpected speech")};window.speechSynthesis.cancel=()=>{};}});
    const user={id:"fixture-owner",role,fullName:"Example Owner",email:"owner@example.invalid",shopId:"fixture",shop:{id:"fixture",name:"Example Atelier",currency:"GHS",plan:"enterprise"}};
    const allowed=role==="madam"?keys:role==="freelancer"?["dashboard","my-jobs","portfolio","community"]:["dashboard","tasks","progress","curriculum","portfolio"];
    const enabled=Object.fromEntries(keys.map(k=>[k,allowed.includes(k)]));
    const access=Object.fromEntries(keys.map(k=>[k,{view:allowed.includes(k),edit:false}]));
    const settings={studioName:"Example Atelier",currency:"GHS"},errors=[],writes=[];
    const customer={id:"fixture-customer",name:"Example customer",customerType:"Regular",_orderCount:1,createdAt:"2026-12-01"};
    const order={id:"fixture-order",customerId:customer.id,customer,garmentDesign:"Ivory linen dress",sellingPrice:1040,fabricCost:100,labourCost:50,deliveryDate:"2027-01-05",orderDate:"2026-12-28",createdAt:"2026-12-28",payments:[],status:"Confirmed",priority:"Normal"};
    const fixtures={"/api/auth/me":{user},"/api/menu-settings":enabled,"/api/role-access":{role,access,granted:[]},"/api/settings":settings,"/api/platform-settings":{},"/api/workspace/activities":{activities:[]},"/api/staff-workspaces":{studios:[],activeStudio:null},"/api/dashboard":{orders:[order],customers:[customer],payments:[],fittings:[],tasks:[],users:[user],settings,styleConcepts:[]},"/api/customers":[customer],"/api/orders":[order],"/api/users":[user],"/api/plan":{plan:"enterprise"},"/api/auth/assistant-preferences":{available:false,memory:null,scope:"a".repeat(64)},"/api/studio-assistant/speech":{enabled:false,available:false},"/api/studio-assistant/professional":{enabled:false,available:false},"/api/style-assist/status":{textReady:false,imageReady:false,conversationEnabled:false,plan:"enterprise",textRemaining:0,imageRemaining:0,consentRequired:true}};
    try{
     page.on("pageerror",e=>errors.push(e.message));
     await page.route("**/*",route=>{const req=route.request(),u=new URL(req.url());if(u.origin!==base.origin)return route.abort();if(!["GET","HEAD"].includes(req.method())){if(u.pathname==="/api/auth/studio-activity")return route.fulfill({json:{ok:true}});writes.push(req.method()+" "+u.pathname);return route.abort();}if(u.pathname.startsWith("/api/"))return route.fulfill({json:fixtures[u.pathname]??[]});return route.continue();});
     await page.goto(base.origin+"/app");await page.locator("[data-workspace-header]").waitFor();await page.evaluate(()=>document.fonts.ready);
     const nav=page.locator("[data-workspace-bottom-nav]"),button=k=>nav.locator('[data-nav-destination="'+k+'"]');
     if(width>=1024){assert.equal(await nav.isVisible(),false);const sidebar=page.getByRole("navigation",{name:"Primary",exact:true});await sidebar.waitFor();assert.ok(await sidebar.locator("[data-nav-destination=orders]").isVisible());continue;}
     await nav.waitFor();
     if(mode==="proposed"){
      assert.deepEqual(await nav.locator("[data-nav-destination]").evaluateAll(es=>es.map(e=>e.getAttribute("data-nav-destination"))),role==="madam"?ownerDest:role==="freelancer"?["dashboard","my-jobs","portfolio","community"]:["dashboard","tasks","progress","curriculum","portfolio"]);
      await page.waitForFunction(()=>document.querySelector("[data-workspace-bottom-nav] [aria-current=page]"));
      assert.equal(await nav.getByRole("button",{name:"Workspace menu"}).count(),0);
      assert.ok(await page.locator("[data-workspace-header]").getByRole("button",{name:"Workspace menu"}).isVisible());
     }
     const sequence=role==="madam"?mode==="proposed"?ownerDest:ownerDest.slice(0,4):await nav.locator("[data-nav-destination]").evaluateAll(es=>es.map(e=>e.dataset.navDestination));
     for(const key of sequence){
      const btn=button(key);await btn.click();await btn.waitFor();await page.waitForFunction(k=>document.querySelector('[data-workspace-bottom-nav] [data-nav-destination="'+k+'"]')?.getAttribute("aria-current")==="page",key);
      await page.waitForTimeout(400);await page.evaluate(()=>document.fonts.ready);
      const metrics=await nav.evaluate(e=>{const b=e.querySelector("[aria-current=page]"),icon=b.querySelector("[data-atelier-dock-icon]"),parent=e.querySelector("[data-workspace-nav-items]"),r=b.getBoundingClientRect(),p=parent.getBoundingClientRect(),css=getComputedStyle(icon),row=getComputedStyle(parent);return {x:getComputedStyle(e).getPropertyValue("--atelier-dock-x"),transform:css.transform,color:css.color,background:getComputedStyle(icon,"::before").backgroundImage,circleOpacity:getComputedStyle(icon,"::before").opacity,transition:css.transitionDuration,center:r.x+r.width/2,parentLeft:p.x,parentWidth:p.width,width:r.width,height:r.height,overflow:document.documentElement.scrollWidth,viewport:innerWidth,mask:e.querySelector("[data-atelier-dock-cradle]")?getComputedStyle(e.querySelector("[data-atelier-dock-cradle]")).maskImage:null}});
      if(mode==="proposed"){
       assert.ok(metrics.width>=44&&metrics.height>=44,"touch target");
       assert.ok(metrics.overflow<=metrics.viewport+1);
       assert.equal(metrics.color,"rgb(255, 255, 255)");assert.match(metrics.background,/radial-gradient/);assert.equal(metrics.circleOpacity,"1");
       assertDockTransform(metrics.transform,1.13);
       assert.ok(metrics.mask&&metrics.mask!=="none");assert.ok(Math.abs(metrics.parentLeft+parseFloat(metrics.x)/100*metrics.parentWidth-metrics.center)<1.5,JSON.stringify(metrics));
      }
      console.log(mode,width,role,key,JSON.stringify(metrics));
      if(capture&&role==="madam"&&(width===390||mode==="proposed"&&width===768))await page.screenshot({path:path.join(capture,mode+"-"+width+"-"+key+".png"),animations:"disabled"});
     }
     if(mode==="proposed"&&role==="madam"){
      const trigger=page.locator("[data-workspace-header]").getByRole("button",{name:"Workspace menu"});await trigger.click();const menu=page.locator("[data-workspace-menu]");await menu.locator("[data-nav-destination=style-assist]").click();await menu.waitFor({state:"hidden"});await page.waitForFunction(()=>document.querySelector("[data-studio-view=style-assist]"));
      assert.equal(await nav.locator("[aria-current=page]").count(),0);assert.equal(await nav.locator("[data-atelier-dock-cradle]").evaluate(el=>getComputedStyle(el).maskImage),"none");
      await page.emulateMedia({reducedMotion:"reduce"});await button("dashboard").click();await page.waitForFunction(()=>document.querySelector("[data-workspace-bottom-nav] [aria-current=page]"));assert.ok(await nav.evaluate(el=>parseFloat(getComputedStyle(el).transitionDuration)<=.001),"reduced motion disables visible animation");assert.ok(await button("dashboard").locator("[data-atelier-dock-icon]").evaluate(el=>getComputedStyle(el,"::before").transitionDuration.split(",").every(v=>parseFloat(v)<=.001)),"reduced-motion circle transition");
      await page.emulateMedia({reducedMotion:"no-preference"});await button("dashboard").hover();await page.mouse.down();await page.waitForTimeout(150);assertDockTransform(await button("dashboard").locator("[data-atelier-dock-icon]").evaluate(el=>getComputedStyle(el).transform),1.04);await page.mouse.up();await button("orders").click();await page.waitForTimeout(50);const moving=await nav.evaluate(el=>parseFloat(getComputedStyle(el).getPropertyValue("--atelier-dock-x")));assert.ok(moving>10&&moving<50,"moving cradle between Home and Orders: "+moving);await page.waitForTimeout(430);assert.equal(await nav.evaluate(el=>parseFloat(getComputedStyle(el).getPropertyValue("--atelier-dock-x"))),50);
     }
     assert.deepEqual(errors,[]);assert.deepEqual(writes,[]);
    }finally{await ctx.close();}
   }
  }
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
