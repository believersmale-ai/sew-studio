// Synthetic-only smoke test against the real local /app entrypoint.
const assert=require("node:assert/strict"),{chromium}=require("playwright"),fs=require("node:fs"),path=require("node:path");
const base=new URL(process.env.STUDIO_TEST_URL||"http://127.0.0.1:35496");assert.equal(base.hostname,"127.0.0.1");
const id="11111111-1111-4111-8111-111111111111",capture=process.env.STUDIO_CAPTURE_DIR||"test-newyear-inventory";
fs.mkdirSync(capture,{recursive:true});
const items=[["Ivory bridal satin",24,45,5,"Fabric"],["Burgundy crepe",4,35,5,"Fabric"],["Invisible zipper",4,7.5,10,"Zippers"],["Gold embroidery thread",18,20,5,"Thread"],["Lemon organza",16,35,5,"Fabric"]].map(([name,quantity,unit_cost,reorder_level,category],i)=>({id:i===0?id:"item-"+i,name,quantity,unit_cost,reorder_level,category,unit:category==="Fabric"?"yards":"pcs",sku:"SYN-"+(i+1),location:"Sample shelf",supplier:"Sample supplier",notes:null}));
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.STUDIO_TEST_CHROMIUM,args:["--no-sandbox","--disable-dev-shm-usage"]});
 try {
  for (const [width,height] of [[320,680],[390,844],[768,1024],[1440,900]]) {
   const context=await browser.newContext({viewport:{width,height},deviceScaleFactor:1,reducedMotion:"reduce",serviceWorkers:"block"});
   const page=await context.newPage();page.setDefaultTimeout(45000);
   let user={id:"synthetic-owner",role:"madam",fullName:"Sample Owner",email:"owner@example.invalid",shopId:"synthetic-studio",shop:{id:"synthetic-studio",name:"Esma Closet · sample",currency:"GHS",plan:"enterprise"}};
   const errors=[];page.on("pageerror",e=>errors.push(e.message));
   const settings={studioName:user.shop.name,currency:"GHS"};
   const access=Object.fromEntries(["dashboard","assets","settings","asset-register","accra-runs","customers","orders","board","fittings"].map(k=>[k,{view:true,edit:true}]));
   const fixtures={"/api/menu-settings":Object.fromEntries(Object.keys(access).map(k=>[k,true])),"/api/role-access":{role:"madam",access,granted:[]},"/api/settings":settings,"/api/platform-settings":{},"/api/dashboard":{orders:[],customers:[],payments:[],fittings:[],tasks:[],users:[],settings},"/api/inventory":{items,movements:[{id:"move",item_id:id,movement_type:"receive",quantity_delta:24,note:"Synthetic receipt",created_at:"2027-01-02T08:00:00Z"}],photosEnabled:false},"/api/workspace/activities":{activities:[]},"/api/staff-workspaces":{studios:[],activeStudio:null},"/api/plan":{plan:"enterprise"}};
   await page.route("**/*",route=>{const req=route.request(),u=new URL(req.url());if(u.origin!==base.origin)return route.abort();if(!["GET","HEAD"].includes(req.method()))return u.pathname==="/api/auth/studio-activity"?route.fulfill({json:{ok:true}}):route.abort();if(!u.pathname.startsWith("/api/"))return route.continue();return route.fulfill({json:u.pathname==="/api/auth/me"?{user}:fixtures[u.pathname]??[]});});
   await page.clock.setFixedTime(new Date("2027-01-02T12:00:00Z"));
   await page.goto(base.origin+"/app#stock="+id,{timeout:120000});
   await page.locator("[data-workspace-header]").waitFor({timeout:120000});
   await page.addStyleTag({content:"nextjs-portal { display:none !important; }"});
   const popup=page.getByRole("region",{name:"New Year notification"});await popup.waitFor();
   const rect=await popup.boundingBox();assert.ok(rect.x>=0&&rect.y>=0&&rect.x+rect.width<=width+1&&rect.y+rect.height<=height+1);
   await page.screenshot({path:path.join(capture,"welcome-"+width+".png"),animations:"disabled"});
   assert.ok(Math.abs(rect.y+rect.height/2-height/2)<=2,"floating greeting is centered vertically");assert.ok(Math.abs(rect.x+rect.width/2-width/2)<=2,"floating greeting is centered horizontally");assert.equal(await page.getByRole("dialog").count(),0,"no dimmer or focus trap");assert.equal(await page.locator("[data-workspace-main]").evaluate(el=>el.getAttribute("aria-hidden")),null,"workspace is not hidden");
   await popup.getByText("Thank you for being part of the Sewsiness community.",{exact:false}).waitFor();
   await popup.getByRole("button",{name:"Continue to studio"}).click();await popup.waitFor({state:"hidden"});
   await page.getByText("1 matching stock item",{exact:true}).waitFor();
   await page.getByRole("button",{name:"View all stock"}).click();await page.getByText("5 matching stock items",{exact:true}).waitFor();
   await page.locator('[aria-label="Inventory overview"]').waitFor();
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
   await page.screenshot({path:path.join(capture,"inventory-"+width+".png"),animations:"disabled"});
   await page.getByRole("button",{name:/View low stock/}).click();await page.getByText("2 matching stock items",{exact:true}).waitFor();
   await page.getByRole("button",{name:/Show all/}).click();await page.getByText("5 matching stock items",{exact:true}).waitFor();
   await page.getByRole("button",{name:"Add stock item"}).click();await page.getByText("New inventory item",{exact:true}).waitFor();await page.getByRole("button",{name:"Cancel",exact:true}).click();
   await page.getByRole("button",{name:"Stock check",exact:true}).click();await page.getByText("Counted",{exact:true}).first().waitFor();await page.getByRole("button",{name:"Stock on hand",exact:true}).click();
   await page.goto(base.origin+"/app");await page.locator("[data-workspace-header]").waitFor();await page.reload();await page.locator("[data-workspace-header]").waitFor();await page.waitForTimeout(1400);assert.equal(await popup.isVisible(),false,"same user does not repeat");
   if(width===390){user={...user,id:"synthetic-staff",role:"staff",fullName:"Sample Staff"};await page.reload();await popup.waitFor();await page.clock.setFixedTime(new Date("2027-01-08T00:00:00Z"));await popup.waitFor({state:"hidden"});await page.reload();await page.locator("[data-workspace-header]").waitFor();await page.waitForTimeout(1200);assert.equal(await popup.isVisible(),false,"expires Jan 8");}
   assert.deepEqual(errors,[]);console.log("PASS",width,"welcome, expiry/persistence, inventory actions and overflow");await context.close();
  }
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
