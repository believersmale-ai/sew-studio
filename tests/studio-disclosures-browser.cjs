const { dismissSeasonalGreeting } = require("./fixture-dismiss-new-year.cjs");
// Real /app entrypoint, intercepted synthetic studio API, no production writes.
const assert=require("node:assert/strict");
const {chromium}=require("playwright");
const fs=require("node:fs");
const path=require("node:path");
const base=new URL(process.env.STUDIO_TEST_URL||"http://127.0.0.1:34962");
assert.equal(base.hostname,"127.0.0.1");
const navKeys=["dashboard","customers","messages","orders","board","fittings","tasks","style-assist","quote","payments","costing","projection","accra-runs","assets","contacts","asset-register","ready-to-wear","team","community","curriculum","webinars","progress","portfolio","certificate","settings","studio-sop","about-studio","staff-workspaces","profile"];
const order={id:"fixture-order",customer:{id:"fixture-customer",name:"Example customer"},customerId:"fixture-customer",garmentDesign:"Example linen dress",sellingPrice:1040,fabricCost:100,labourCost:50,priority:"Normal",orderDate:"2026-12-28",deliveryDate:"2027-01-05",payments:[],status:"Confirmed",createdAt:"2026-12-28T10:00:00Z"};
const customer={id:"fixture-customer",name:"Example customer",customerType:"Regular",createdAt:"2026-12-01T10:00:00Z",_orderCount:1};
const product={id:"fixture-product",title:"Example linen product",price:250,description:"Synthetic only",category:"Dresses",published:false,variants:[{id:"fixture-variant",size:"M",color:"Cream",stock:2}],gallery_images:[]};
const widthList=(process.env.STUDIO_UI_WIDTHS||"390,768,1440").split(",").map(Number);
const seen=new Set();
const capture=process.env.STUDIO_PROFESSIONAL_CAPTURE_DIR;
async function check(page,key,width,role) {
  await page.locator(`[data-studio-view="${key}"]`).waitFor();
  await page.getByText("Loading page…",{exact:true}).waitFor({state:"hidden"});
  await page.evaluate(()=>document.fonts.ready);
  await page.waitForTimeout(110);
  const dimensions=await page.evaluate(()=>({viewport:innerWidth,scroll:document.documentElement.scrollWidth,title:document.querySelectorAll("[data-workspace-header] h1").length}));
  assert.ok(dimensions.scroll<=dimensions.viewport+1,`${role}/${key}/${width} overflow: ${JSON.stringify(dimensions)}`);
  assert.equal(dimensions.title,1,`${role}/${key}/${width} title`);
  assert.equal(await page.locator("[data-workspace-header]").count(),1);
  assert.ok(await page.locator("[data-studio-view]").isVisible());
  if(capture&&width===390)await page.screenshot({path:path.join(capture,`${role}-${key}.png`),animations:"disabled"});
  seen.add(key);console.log("PASS",role,width,key);
}
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.STUDIO_TEST_CHROMIUM,args:["--no-sandbox","--disable-dev-shm-usage"]});
 try{
  for(const width of widthList){
   const mobile=width<1024;
   for(const role of ["madam"]){
    const context=await browser.newContext({viewport:{width,height:width===320?740:width===768?1024:900},deviceScaleFactor:1,isMobile:mobile,hasTouch:mobile,reducedMotion:"reduce",serviceWorkers:"block"});
    const page=await context.newPage();await dismissSeasonalGreeting(page);page.setDefaultTimeout(25000);
    await page.addInitScript(()=>{window.SpeechRecognition=undefined;if(window.speechSynthesis){window.speechSynthesis.getVoices=()=>[];window.speechSynthesis.speak=()=>{throw Error("Unexpected speech")};window.speechSynthesis.cancel=()=>{};}});
    const errors=[],writes=[];
    page.on("pageerror",e=>errors.push(e.message));
    const studioName=width===320?"Example atelier with a very long studio name":"Example Atelier";
    const user={id:"fixture-user",role,fullName:"Example User",email:"fixture@example.invalid",shopId:"fixture",shop:{id:"fixture",name:studioName,currency:"GHS",plan:"enterprise"}};
    const settings={studioName,currency:"GHS"};
    const keys=[...navKeys,"my-jobs"];const available=role==="madam"?keys:["dashboard","my-jobs","portfolio","community"];
    const enabled=Object.fromEntries(keys.map(k=>[k,available.includes(k)]));
    const access=Object.fromEntries(keys.map(k=>[k,{view:available.includes(k),edit:role==="madam"&&available.includes(k)}]));
    const fixtures={
      "/api/auth/me":{user},"/api/menu-settings":enabled,"/api/role-access":{role,access,granted:[]},"/api/settings":settings,"/api/platform-settings":{},"/api/workspace/activities":{activities:[]},"/api/staff-workspaces":{studios:[],activeStudio:null},
      "/api/dashboard":{orders:[order],customers:[customer],payments:[],fittings:[],tasks:[],users:[],settings},"/api/customers":[customer],"/api/customers/fixture-customer":{customer,orders:[order],measurements:[],feedback:[],styleConcepts:[],paymentHistory:[]},
      "/api/orders":[order],"/api/orders/fixture-order":order,"/api/users":[user],"/api/plan":{plan:"enterprise"},
      "/api/inventory":{items:[],movements:[]},"/api/asset-register":{assets:[],staff:[]},"/api/platform-handbook":{about:"Official copy preserved.",sop:"Existing procedure."},
      "/api/costing/accuracy":{total:0,accurate:0,accuracyPercent:null,trend:[],rows:[]},"/api/ready-to-wear":[product],"/api/ready-to-wear/orders":[],
      "/api/ready-to-wear/analytics":{month:"2026-12",summary:{paid_orders:0,revenue:"0",units:"0",unknown_cost_orders:0,known_gross_profit:"0",known_cost_revenue:"0"},inventory:{units:"0",retail_value:"0",low_variants:0,known_stock_cost:"0",unknown_stock_units:"0"},products:[]},
      "/api/style-assist/status":{textReady:false,imageReady:false,conversationEnabled:false,plan:"enterprise",textRemaining:0,imageRemaining:0,period:"trial",imagePeriod:"trial",consentRequired:true},
    };
    await page.route("**/*",route=>{
      const r=route.request(),u=new URL(r.url());
      if(u.origin!==base.origin)return route.abort();
      if(!["GET","HEAD"].includes(r.method())){if(u.pathname==="/api/auth/studio-activity")return route.fulfill({json:{ok:true}});writes.push(r.method()+" "+u.pathname);return route.abort();}
      if(!u.pathname.startsWith("/api/"))return route.continue();
      return route.fulfill({json:fixtures[u.pathname]??[]});
    });
    async function navigate(key) {
      if(mobile){
        const trigger=page.locator("[data-workspace-header]").getByRole("button",{name:"Workspace menu"});
        await trigger.click();
        const menu=page.locator("[data-workspace-menu]");
        await menu.locator(`[data-nav-destination="${key}"]`).click();
        await menu.waitFor({state:"hidden"});
      }else await page.getByRole("navigation",{name:"Primary",exact:true}).locator(`[data-nav-destination="${key}"]`).click();
      await check(page,key,width,role);
      assert.deepEqual(errors,[],`${role}/${key} error`);
    }
    try{
      await page.goto(base.origin+"/app");
      await check(page,"dashboard",width,role);
      if(mobile){
        const dock=page.locator("[data-workspace-bottom-nav]");
        const row=await dock.locator("[data-nav-destination]").evaluateAll(nodes=>nodes.map(n=>n.getAttribute("data-nav-destination")));
        assert.deepEqual(row,role==="madam"?["dashboard","customers","orders","board","fittings"]:["dashboard","my-jobs","portfolio","community"]);
        assert.ok(await dock.locator("button").evaluateAll(nodes=>nodes.every(n=>{const r=n.getBoundingClientRect();return r.width>=44&&r.height>=48})));
        const trigger=page.locator("[data-workspace-header]").getByRole("button",{name:"Workspace menu"});
        await trigger.focus();await page.keyboard.press("Enter");
        const menu=page.locator("[data-workspace-menu]");await menu.waitFor();
        const search=menu.getByRole("searchbox",{name:"Filter menu"});await search.fill("Finance");
        const restricted=menu.locator('[data-nav-destination="payments"]');
        assert.equal(await restricted.count(),role==="madam"?1:0);
        await search.fill("");
        assert.equal(await menu.locator('[data-nav-destination="dashboard"]').count(),1);
        if(capture&&width===390)await page.screenshot({path:path.join(capture,`${role}-menu.png`),animations:"disabled"});
        await page.keyboard.press("Escape");await menu.waitFor({state:"hidden"});
        // Radix FocusScope restores focus in its deferred unmount callback.
        // A hidden drawer does not yet guarantee focus restoration; require the
        // same precise target within a bounded time rather than racing it.
        await page.waitForFunction(()=>document.activeElement===document.querySelector("[data-workspace-menu-trigger]"),null,{timeout:2000});
        assert.ok(await trigger.evaluate(el=>el===document.activeElement),"focus returns to menu trigger");
      }
      if(!mobile){
        const sidebar=page.locator("#studio-sidebar");const before=await sidebar.locator("[data-nav-destination]").count();
        const toggle=page.getByRole("button",{name:"Collapse sidebar",exact:true});await toggle.focus();await page.keyboard.press("Enter");
        assert.equal(await sidebar.getAttribute("data-collapsed"),"true");assert.equal(await sidebar.locator("[data-nav-destination]").count(),before);
        const item=sidebar.getByRole("button",{name:"Dashboard",exact:true}).first(); if(await item.count()){await item.focus();await page.getByRole("tooltip").waitFor();}
        if(capture)await page.screenshot({path:path.join(capture,`${role}-sidebar-collapsed-${width}.png`),animations:"disabled"});
        const expand=page.getByRole("button",{name:"Expand sidebar",exact:true});await expand.click();assert.equal(await sidebar.getAttribute("data-collapsed"),"false");
        if(capture)await page.screenshot({path:path.join(capture,`${role}-sidebar-expanded-${width}.png`),animations:"disabled"});
      }
      // Verify actual marker orientation and 44px controls, via computed CSS.
      async function marker(trigger) {
        return trigger.evaluate(el=>{
          const icon=el.querySelector("svg.lucide-chevron-down,span[aria-hidden=true][class*=rotate-180]");
          const css=icon?getComputedStyle(icon):getComputedStyle(el,"::after");
          const m=new DOMMatrixReadOnly(css.transform==="none"?undefined:css.transform);
          return {angle:Math.round(Math.atan2(m.b,m.a)*180/Math.PI),rotate:css.rotate,height:el.getBoundingClientRect().height};
        });
      }
      async function nativeDisclosure(summary) {
        await summary.waitFor();await summary.scrollIntoViewIfNeeded();
        const initial=await summary.evaluate(el=>el.parentElement.open);
        if(initial)await summary.click();
        const closed=await marker(summary);
        await summary.focus();await page.keyboard.press("Space");
        assert.ok(await summary.evaluate(el=>el.parentElement.open),"Space opens");
        const opened=await marker(summary);
        assert.ok(closed.height>=44&&opened.height>=44,"44px hit target");
        assert.equal(closed.rotate,"0deg");assert.equal(opened.rotate,"0deg");
        assert.equal(Math.abs(opened.angle-closed.angle),180,"one 180 degree chevron rotation");
        await page.keyboard.press("Enter");
        assert.equal(await summary.evaluate(el=>el.parentElement.open),false,"Enter closes");
      }
      await navigate("orders");
      await nativeDisclosure(page.locator("summary").filter({hasText:"Filters & sorting"}));
      await navigate("profile");
      await nativeDisclosure(page.locator("summary").filter({hasText:"Personal & professional information"}));
      const privacy=page.getByRole("region",{name:"Privacy and AI permissions",exact:true}).getByRole("button").first();
      const panelId=await privacy.getAttribute("aria-controls");
      assert.ok(panelId,"stable privacy control target");
      const controlled=page.locator("[id="+JSON.stringify(panelId)+"]");
      assert.equal(await controlled.count(),1);
      assert.equal(await controlled.isVisible(),false);
      await privacy.focus();await page.keyboard.press("Enter");
      assert.equal(await privacy.getAttribute("aria-expanded"),"true");
      await controlled.waitFor({state:"visible"});
      await privacy.focus();await page.keyboard.press("Space");
      assert.equal(await privacy.getAttribute("aria-expanded"),"false");
      assert.equal(await controlled.isVisible(),false);
      await navigate("settings");
      const settingsSection=page.getByRole("navigation",{name:"Settings sections"}).getByRole("button",{name:"Pricing & policies",exact:true});
      await settingsSection.focus();await page.keyboard.press("Enter");
      assert.equal(await settingsSection.getAttribute("aria-current"),"page","Selected settings section is announced consistently at every width");
      const money=page.locator("summary").filter({hasText:/^Money$/});
      await nativeDisclosure(money);
      await money.click();
      const deposit=page.getByLabel("Deposit required (%)");
      await deposit.waitFor();
      const before=await deposit.inputValue();
      await deposit.fill("35");await money.click();await money.click();
      assert.equal(await deposit.inputValue(),"35","native disclosure preserves unsaved draft");
      await deposit.fill(before);await money.click();
      await navigate("team");
      const more=page.getByRole("button",{name:"More options",exact:true});
      await more.waitFor();const actionsId=await more.getAttribute("aria-controls");
      const actions=page.locator("[id="+JSON.stringify(actionsId)+"]");
      assert.equal(await actions.isVisible(),false);
      await more.focus();await page.keyboard.press("Enter");
      await actions.getByRole("button",{name:"Manage staff tasks",exact:true}).waitFor();
      await nativeDisclosure(actions.locator("summary").filter({hasText:"Invite a team member"}));
      await page.getByRole("button",{name:"Fewer options",exact:true}).click();
      assert.equal(await actions.isVisible(),false);
      console.log("PASS disclosure workflow",width);
      assert.deepEqual(writes,[],"visual navigation cannot perform business writes");
      assert.deepEqual(errors,[],"no uncaught page errors");
    }catch(e){console.error("FAIL",role,width,await page.locator("body").innerText().catch(()=>''));throw e}
    finally{await context.close()}
   }
  }
  console.log("PASS all disclosure workflows");
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
