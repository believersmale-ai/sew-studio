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
const widthList=(process.env.STUDIO_UI_WIDTHS||"320,390,768,1440").split(",").map(Number);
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
   for(const role of ["madam","freelancer"]){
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
      if(role==="freelancer"){
        await navigate("my-jobs");
      }else{
        for(const key of navKeys.filter(k=>k!=="dashboard"))await navigate(key);
        assert.equal(await page.getByRole("region",{name:"Privacy and AI permissions",exact:true}).count(),1,"privacy controls have distinct React keys and mount once");
        await navigate("customers");
        await page.getByRole("button",{name:/Example customer/}).first().click();
        await check(page,"customer",width,role);
        if(width>=1024)await page.getByRole("tab",{name:"Measurements",exact:true}).click();
        else await page.getByRole("combobox",{name:"Customer section"}).selectOption("measurements");
        await page.getByText("No measurements on file",{exact:true}).waitFor();
        await navigate("orders");
        const orderButton=page.getByRole("button",{name:/Example linen dress/}).first();
        if(await orderButton.count())await orderButton.click();
        else await page.getByText("Example linen dress",{exact:true}).first().click();
        await check(page,"order",width,role);
        await navigate("dashboard");await page.getByRole("button",{name:"New order",exact:true}).first().click();
        await check(page,"new-order",width,role);
        await navigate("ready-to-wear");
        const editor=page.locator("#studio-product-editor");
        await page.getByText("Example linen product",{exact:false}).first().waitFor();
        assert.equal(await editor.evaluate(el=>el.open),false);
        await editor.locator("summary").click();
        await editor.getByRole("textbox",{name:"Dress name"}).fill("Unsaved fictional draft");
        await editor.locator("summary").click();await editor.locator("summary").click();
        assert.equal(await editor.getByRole("textbox",{name:"Dress name"}).inputValue(),"Unsaved fictional draft","closing disclosure keeps draft fields");
        await editor.locator("summary").click();
        await page.getByRole("button",{name:"Edit",exact:true}).first().click();
        assert.equal(await editor.evaluate(el=>el.open),true,"edit reveals existing editor");
        await editor.getByRole("textbox",{name:"Dress name"}).waitFor();
        assert.equal(await editor.getByRole("textbox",{name:"Dress name"}).inputValue(),"Example linen product");
        await page.getByRole("button",{name:"Cancel editing",exact:true}).click();
      }
      assert.deepEqual(writes,[],"visual navigation cannot perform business writes");
      assert.deepEqual(errors,[],"no uncaught page errors");
    }catch(e){console.error("FAIL",role,width,await page.locator("body").innerText().catch(()=>''));throw e}
    finally{await context.close()}
   }
  }
  assert.equal(seen.size,33,`All actual route keys must render, saw ${[...seen]}`);
  console.log("PASS all 33 signed-in studio route keys");
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
