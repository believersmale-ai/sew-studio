const assert=require("node:assert/strict"),{chromium}=require("playwright"),fs=require("node:fs"),path=require("node:path");
const base=new URL(process.env.INVENTORY_TEST_URL);assert.equal(base.hostname,"127.0.0.1");assert.equal(base.port,"35482");
const fixture=JSON.parse(fs.readFileSync("/tmp/inventory-fixture-browser.json","utf8")),out=process.env.INVENTORY_PREVIEW_DIR||"/tmp/inventory-previews";fs.mkdirSync(out,{recursive:true});
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.STUDIO_TEST_CHROMIUM,args:["--no-sandbox","--disable-dev-shm-usage"]});
 try{
  for(const [width,height,label] of [[390,844,"phone"],[768,1024,"tablet"],[1440,900,"desktop"]]){
   if(process.env.INVENTORY_DEVICE&&process.env.INVENTORY_DEVICE!==label)continue;
   const context=await browser.newContext({viewport:{width,height},reducedMotion:"reduce",serviceWorkers:"block"});
   await context.addCookies([{name:"sew_session",value:fixture.token,url:base.origin}]);
   const page=await context.newPage();page.setDefaultTimeout(40000);
   await page.route("**/*",route=>new URL(route.request().url()).origin===base.origin?route.continue():route.abort());
   await page.goto(new URL("/app#stock="+fixture.id,base).href);
   await page.getByText("1 matching stock item",{exact:true}).waitFor({timeout:120000});
   await page.addStyleTag({content:"nextjs-portal{display:none!important}"});
   const snap=async(name)=>{await page.waitForFunction(()=>Array.from(document.images).filter(i=>i.src.includes("/photo?")).every(i=>i.complete&&i.naturalWidth>0)).catch(()=>{});await page.screenshot({path:path.join(out,`${label}-${name}.png`),fullPage:false,animations:"disabled"});assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1),true,"No page horizontal overflow");};
   await snap("qr-record");
   await page.getByRole("button",{name:"View all stock"}).click();
   await page.getByText("5 matching stock items",{exact:true}).waitFor();
   await snap("inventory");
   await page.getByLabel("Search inventory").fill("Satin");
   await page.getByText("3 matching stock items",{exact:true}).waitFor();
   await snap("variants");
   await page.getByLabel("Search inventory").fill("");
   await page.getByRole("button",{name:"Add stock item"}).first().click();
   await page.getByLabel("Item / group name").fill("Test linen");
   await page.getByText("Colour & size variants",{exact:true}).click();
   await page.getByLabel("Colour (optional)").fill("Natural");
   await page.getByLabel("Fabric width (inches)").fill("45");
   await page.getByLabel("Opening quantity").fill("10");
   await page.getByLabel("Unit cost (GHS)").fill("35");
   await snap("add-item");
   await page.getByRole("button",{name:"Cancel",exact:true}).first().click();
   await page.getByLabel("Search inventory").fill("Lemon organza");
   await page.getByText("1 matching stock item",{exact:true}).waitFor();
   await page.getByRole("button",{name:"Move stock",exact:true}).filter({visible:true}).first().click();
   const dialog=page.getByRole("dialog",{name:"Record stock movement"});
   await dialog.getByLabel("Movement",{exact:true}).selectOption("issue");
   await dialog.getByLabel("Production order (optional)").selectOption(fixture.orders.unknown);
   await dialog.getByLabel("Quantity to move").fill("1");
   await dialog.getByLabel("This is studio-owned fabric").check();
   await snap("order-issue");
   // Verify a single actual UI submission on the desktop, with the other
   // screenshots using no writes. Synthetic record only.
   if(label==="desktop"){
    await dialog.getByRole("button",{name:"Record movement",exact:true}).click();
    await page.getByText("Stock movement recorded",{exact:true}).waitFor();
    const response=await context.request.get(new URL("/api/orders/"+fixture.orders.unknown+"/inventory",base).href);
    assert.equal(response.status(),200);const usage=await response.json();assert.ok(usage.lines.length>=1);assert.ok(usage.totalMaterialCost>0);
    await page.goto(new URL("/app#attention=order:"+fixture.shop+":"+fixture.orders.unknown,base).href);
    const costTab=page.getByRole("tab",{name:"Costing",exact:true}).filter({visible:true}).last();
    await costTab.waitFor({timeout:40000});await costTab.click();
    await page.getByText("Tracked material cost to date",{exact:true}).waitFor();
    await snap("true-cost");
    await page.goto(new URL("/app#stock="+fixture.id,base).href);
    await page.getByText("1 matching stock item",{exact:true}).waitFor();
   }else await dialog.getByRole("button",{name:"Cancel",exact:true}).click();
   await page.getByRole("button",{name:"Stock check",exact:true}).click();
   await page.getByLabel("Counted",{exact:true}).first().fill("0");
   await page.getByRole("button",{name:"Review count",exact:true}).filter({visible:true}).first().click();
   const countDialog=page.getByRole("dialog",{name:"Confirm stock count"});await countDialog.getByLabel("Reference / reason").fill("Synthetic physical review");
   await snap("count-confirm");
   await countDialog.getByRole("button",{name:"Cancel",exact:true}).click();
   await page.getByRole("button",{name:"Stock on hand",exact:true}).click();
   await page.getByRole("button",{name:"Label",exact:true}).filter({visible:true}).first().click();
   const qr=page.getByRole("img",{name:"QR code to open the stock item",exact:true});await qr.waitFor();assert.ok((await qr.getAttribute("src")).startsWith("data:image/png"));
   await snap("label");
   console.log(label,"inventory, variants, add item, movement, stock check, and QR screenshots passed");await context.close();
  }
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exit(1)});
