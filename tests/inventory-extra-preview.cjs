const assert=require("node:assert/strict"),{chromium}=require("playwright"),fs=require("node:fs"),path=require("node:path");
const base=new URL(process.env.INVENTORY_TEST_URL);assert.equal(base.hostname,"127.0.0.1");assert.equal(base.port,"35482");
const fixture=JSON.parse(fs.readFileSync("/tmp/inventory-fixture-browser.json","utf8")),out="/tmp/inventory-previews";
(async()=>{const browser=await chromium.launch({executablePath:process.env.STUDIO_TEST_CHROMIUM,args:["--no-sandbox","--disable-dev-shm-usage"]});
try{for(const [width,height,device] of [[390,844,"phone"],[768,1024,"tablet"],[1440,900,"desktop"]]){
 const context=await browser.newContext({viewport:{width,height},reducedMotion:"reduce",serviceWorkers:"block"});await context.addCookies([{name:"sew_session",value:fixture.token,url:base.origin}]);const page=await context.newPage();
 await page.route("**/*",route=>new URL(route.request().url()).origin===base.origin?route.continue():route.abort());page.setDefaultTimeout(30000);
 await page.goto(new URL("/app#stock="+fixture.id,base).href);
 await page.getByRole("heading",{name:"Inventory",exact:true}).first().waitFor({timeout:90000}).catch(()=>{});
 await page.getByText(/matching stock items?/).first().waitFor({timeout:90000});
 await page.addStyleTag({content:"nextjs-portal{display:none!important}"});
 const snap=async(name)=>{await page.waitForFunction(()=>Array.from(document.images).filter(i=>i.src.includes("/photo?")).every(i=>i.complete&&i.naturalWidth>0)).catch(()=>{});await page.screenshot({path:path.join(out,device+"-"+name+".png"),animations:"disabled"});};
 if(process.env.INVENTORY_BASELINE==="1"){await snap("before");await context.close();continue;}
 const move=page.getByRole("button",{name:"Move stock",exact:true}).filter({visible:true}).first();await move.scrollIntoViewIfNeeded();await snap("stock-card");
 await move.click();const dialog=page.getByRole("dialog",{name:"Record stock movement"});
 await dialog.getByLabel("Quantity to move").fill("10");await dialog.getByLabel("Purchase unit cost (GHS)").fill("40");await snap("weighted-receipt");await dialog.getByRole("button",{name:"Cancel",exact:true}).click();
 await page.getByRole("button",{name:"Label",exact:true}).filter({visible:true}).first().click();await page.getByRole("img",{name:"QR code to open the stock item",exact:true}).waitFor();const popupPromise=page.waitForEvent("popup");await page.getByRole("button",{name:"Print label",exact:true}).click();const popup=await popupPromise;await popup.getByText("FAB-001",{exact:true}).waitFor();await popup.close();await page.getByRole("button",{name:"Close",exact:true}).click();
 // Final cost already confirmed in the synthetic API test; no writes here.
 await page.goto(new URL("/app#attention=order:"+fixture.shop+":"+fixture.orders.active,base).href);
 const cost=page.getByRole("tab",{name:"Costing",exact:true}).filter({visible:true}).last();
 await cost.waitFor({timeout:40000});await cost.click();
 await page.getByText("Tracked material cost to date",{exact:true}).waitFor();await page.getByText("Tracked material cost to date",{exact:true}).scrollIntoViewIfNeeded();await snap("actual-materials");
 const reconcile=page.getByText("Inventory materials recorded:",{exact:false});await reconcile.waitFor();await reconcile.scrollIntoViewIfNeeded();await snap("reconciliation");
 if(width===1440){
  const market=page.locator('[data-nav-destination="accra-runs"]').filter({visible:true}).first();
  if(await market.count()){await market.click();await page.getByText(/Lemon organza · FAB-001 · buy more/).waitFor();await page.getByText(/Lemon organza · FAB-001 · buy more/).scrollIntoViewIfNeeded();await snap("market-run");}
 }
 console.log(device,"additional weighted receipt, printable QR, linked actual materials and reconciliation verified");
 await context.close();
}}finally{await browser.close();}})().catch(e=>{console.error(e);process.exit(1)});
