const { dismissSeasonalGreeting } = require("./fixture-dismiss-new-year.cjs");
// Real Studio entry/navigation and vector editor, with synthetic API fixtures.
// No browser request reaches a production host or creates an order.
const assert=require("node:assert/strict");
const {chromium}=require("playwright");
const {randomUUID}=require("node:crypto");
const sharp=require("sharp");
const base=new URL(process.env.STUDIO_TEST_URL||"http://127.0.0.1:3240");
assert.equal(base.hostname,"127.0.0.1");
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.STUDIO_TEST_CHROMIUM||undefined,args:["--no-sandbox"]});
 const picture=await sharp({create:{width:100,height:100,channels:3,background:"#be8d4c"}}).png().toBuffer();
 try{
  for(const width of [320,390,1440]){
   const studioId=randomUUID(),ownerId=randomUUID(),customerId=randomUUID(),originalSetId=randomUUID(),latestSetId=randomUUID();
   const page=await browser.newPage({viewport:{width,height:850},deviceScaleFactor:1,isMobile:width<768,hasTouch:width<768,reducedMotion:"reduce",serviceWorkers:"block"});await dismissSeasonalGreeting(page);
   page.setDefaultTimeout(15000);
   const user={id:ownerId,role:"madam",fullName:"Fixture Owner",email:"fixture@example.invalid",shopId:studioId,shop:{id:studioId,name:"Example Atelier",currency:"GHS",plan:"enterprise"}};
   const enabled={dashboard:true,orders:true,board:true,customers:true,payments:true};
   const access=Object.fromEntries(Object.keys(enabled).map(k=>[k,{view:true,edit:true}]));
   const fixtures={"/api/auth/me":{user},"/api/menu-settings":enabled,"/api/role-access":{role:"madam",access},"/api/settings":{studioName:"Example Atelier",currency:"GHS"},"/api/platform-settings":{},"/api/dashboard":{orders:[],payments:[],fittings:[],tasks:[],users:[],customers:[]},"/api/orders":[],"/api/tasks":[],"/api/plan":{plan:"enterprise"}};
   let saved=null,writes=0,unexpected=0;
   await page.route("**/*",async route=>{
    const req=route.request(),url=new URL(req.url());if(url.origin!==base.origin)return route.abort();
    if(url.pathname==="/api/design-plans"){
     if(url.searchParams.has("measurementCustomers"))return route.fulfill({json:{studioId,customers:[{id:customerId,name:"Sample customer"}]}});
     if(url.searchParams.has("measurementCustomer")){
      assert.equal(url.searchParams.get("measurementCustomer"),customerId);
      if(url.searchParams.has("measurementSet")){
       assert.equal(url.searchParams.get("measurementSet"),originalSetId);
       return route.fulfill({json:{studioId,bodyCm:{bust:86.4,waist:68.6},finishedCm:{length:104.1},dateTaken:"2026-10-01",setName:"Original fitting"}});
      }
      return route.fulfill({json:{studioId,customer:{id:customerId,name:"Sample customer"},sets:[{id:latestSetId,setName:"Recent fitting",garmentType:"Dress",dateTaken:"2026-12-01",customerApproval:"Approved"},{id:originalSetId,setName:"Original fitting",garmentType:"Dress",dateTaken:"2026-10-01",customerApproval:"Pending"}]}});
     }
     if(req.method()==="PUT"){const draft=JSON.parse(req.postData());assert.equal(draft.studioId,studioId);assert.equal(draft.linkedOrderId,null);assert.equal(draft.document.reference,null);assert.equal(draft.revision,saved?.revision??null);writes++;
      saved={id:draft.id,revision:randomUUID(),linkedOrderId:draft.linkedOrderId,document:draft.document,updatedAt:new Date().toISOString()};return route.fulfill({json:{studioId,design:saved}});}
     if(url.searchParams.get("asset")==="fabric")return route.fulfill({contentType:"image/jpeg",body:Buffer.from(saved.document.fabric.split(",")[1],"base64")});
     if(url.searchParams.has("id"))return route.fulfill({json:{studioId,design:saved}});
     const designs=saved?[{...saved,document:{...saved.document,fabric:undefined,reference:undefined},hasFabric:!!saved.document.fabric}]:[];
     return route.fulfill({json:{studioId,designs,counts:saved?[{status:saved.document.status,count:1}]:[],hasMore:false}});
    }
    if(!["GET","HEAD"].includes(req.method())){if(!["/api/auth/studio-activity","/api/studio-release"].includes(url.pathname))unexpected++;return route.abort();}
    if(url.pathname.startsWith("/api/"))return route.fulfill({json:fixtures[url.pathname]??[]});
    return route.continue();
   });
   await page.goto(new URL("/app",base).href);
   const nav=page.getByRole("navigation",{name:width<768?"Primary mobile navigation":"Primary",exact:true});
   await nav.getByRole("button",{name:"Orders",exact:true}).click();
   await page.getByRole("button",{name:"Design planner",exact:true}).click();
   // Mobile globals override max-width utilities; filters must never overlap or collapse.
   await page.getByRole("heading",{name:"No designs yet",exact:true}).waitFor();
   const search=page.getByRole("searchbox",{name:"Search designs"}),filter=page.getByRole("combobox",{name:"Filter garment types"});
   const [searchBox,filterBox]=await Promise.all([search.boundingBox(),filter.boundingBox()]);
   assert.ok(searchBox.width>=140&&filterBox.width>=130,"Both filter controls remain readable");
   assert.ok(searchBox.x+searchBox.width<=filterBox.x||searchBox.y+searchBox.height<=filterBox.y,"Filter controls must not overlap");
   assert.ok(searchBox.x>=0&&filterBox.x+filterBox.width<=width+1,"Filter controls stay inside the viewport");
   assert.equal(await page.getByRole("button",{name:"New design",exact:true}).count(),1,"One primary creation action");
   if(process.env.DESIGN_MEASURE_PREVIEW_DIR)await page.screenshot({path:process.env.DESIGN_MEASURE_PREVIEW_DIR+"/Sewsiness-Design-List-"+width+".png"});
   await search.fill("does not exist");
   await page.getByRole("heading",{name:"No matching designs",exact:true}).waitFor();
   await page.getByRole("button",{name:"Clear filters",exact:true}).click();
   await page.getByRole("heading",{name:"No designs yet",exact:true}).waitFor();
   assert.equal(await search.inputValue(),"");
   assert.equal(await filter.inputValue(),"all");
   if(width===320){console.log("320px: nonoverlapping search and garment filters, one new design action passed");await page.close();continue;}
   await page.getByRole("button",{name:"New design",exact:true}).click();
   await page.getByRole("button",{name:"Skip to drawing board",exact:true}).click();
   await page.getByRole("button",{name:"Start blank canvas",exact:true}).click();
   await page.getByRole("textbox",{name:"Design name"}).fill("Independent sample dress");
   // Copy a specific original customer set before any order exists.
   await page.getByRole("button",{name:"Copy confirmed customer measurements",exact:true}).click();
   const picker=page.getByRole("dialog",{name:"Use customer measurements"});
   await picker.getByRole("combobox",{name:"Customer",exact:true}).selectOption(customerId);
   await picker.getByRole("combobox",{name:"Confirmed measurement set",exact:true}).selectOption(originalSetId);
   if(width===1440)assert.ok((await picker.boundingBox()).width<=600,"Customer measurement picker is a compact desktop dialog");
   if(process.env.DESIGN_MEASURE_PREVIEW_DIR)await page.screenshot({path:process.env.DESIGN_MEASURE_PREVIEW_DIR+"/Sewsiness-Original-Measurements-"+width+".png"});
   await picker.getByRole("button",{name:"Use original measurements",exact:true}).click();
   assert.equal(await page.getByRole("spinbutton",{name:"Bust girth (in)",exact:true}).inputValue(),"34");
   assert.equal(await page.getByRole("spinbutton",{name:"Garment length (in)",exact:true}).inputValue(),"41");

   // Actual pointer drawing on a blank canvas without any upload or order.
   const canvas=page.getByRole("img",{name:"front drawing canvas"});
   await canvas.scrollIntoViewIfNeeded();const b=await canvas.boundingBox();
   await page.mouse.move(b.x+b.width*.2,b.y+b.height*.2);await page.mouse.down();
   await page.mouse.move(b.x+b.width*.5,b.y+b.height*.38,{steps:8});await page.mouse.move(b.x+b.width*.6,b.y+b.height*.55,{steps:6});await page.mouse.up();
   assert.ok(await canvas.locator("[data-sketch-element]").count()===1,"Independent freehand line");
   await page.getByRole("button",{name:"Undo",exact:true}).click();assert.equal(await canvas.locator("[data-sketch-element]").count(),0);
   await page.getByRole("button",{name:"Redo",exact:true}).click();assert.equal(await canvas.locator("[data-sketch-element]").count(),1);
   await page.getByRole("button",{name:"Rectangle",exact:true}).click();
   await canvas.scrollIntoViewIfNeeded();const c=await canvas.boundingBox();
   await page.mouse.move(c.x+c.width*.3,c.y+c.height*.25);await page.mouse.down();await page.mouse.move(c.x+c.width*.7,c.y+c.height*.65,{steps:6});await page.mouse.up();
   assert.equal(await canvas.locator("[data-sketch-element]").count(),2);
   await page.getByLabel("Fabric picture file").setInputFiles({name:"fabric.png",mimeType:"image/png",buffer:picture});
   await page.getByText("Fabric pattern applied to closed garment shapes.").waitFor();
   await page.getByRole("slider",{name:/Tint intensity/}).fill("35");
   assert.ok(await canvas.locator("pattern image").count());
   await page.getByRole("spinbutton",{name:"Bust girth (in)",exact:true}).fill("36");
   await page.getByRole("spinbutton",{name:"Waist girth (in)",exact:true}).fill("28");
   await page.getByRole("spinbutton",{name:"Garment length (in)",exact:true}).fill("43");
   assert.equal(await canvas.getByText(/Bust|Waist|43/).count(),0,"Measurements never appear on the illustration");
   await page.getByRole("button",{name:"Save draft",exact:false}).click();
   await page.getByText("Design saved.",{exact:true}).waitFor();
   assert.equal(writes,1);assert.equal(saved.document.front[0].kind,"pen");assert.equal(saved.document.front[1].fill,"fabric");assert.equal(saved.document.tintStrength,.35);assert.equal(saved.document.measurements.bodyCm.bust,91.4);assert.equal(saved.document.measurements.finishedCm.length,109.2);
   assert.ok(saved.document.fabric.startsWith("data:image/jpeg;base64,"));
   assert.equal(unexpected,0,"No order or finance mutation");
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
   await page.getByRole("button",{name:"Design planner",exact:true}).click();
   await page.getByRole("button",{name:/Independent sample dress/}).click();
   await page.getByRole("textbox",{name:"Design name"}).waitFor();
   assert.equal(await page.getByRole("textbox",{name:"Design name"}).inputValue(),"Independent sample dress");
   assert.equal(await canvas.locator("[data-sketch-element]").count(),2);
   assert.equal(await page.getByRole("spinbutton",{name:"Bust girth (in)",exact:true}).inputValue(),"36");
   assert.equal(await page.getByRole("spinbutton",{name:"Garment length (in)",exact:true}).inputValue(),"43");
   if(process.env.DESIGN_MEASURE_PREVIEW_DIR){
    page.once("dialog",dialog=>dialog.accept());await page.getByRole("combobox",{name:"Choose garment outline",exact:true}).selectOption("wrap");
    await page.getByRole("textbox",{name:"Design name"}).fill("Sample wrap dress");
    await page.getByRole("spinbutton",{name:"Hip girth (in)",exact:true}).fill("40");
    await page.getByRole("spinbutton",{name:"Across shoulder (in)",exact:true}).fill("15");
    await page.getByRole("spinbutton",{name:"Sleeve length (in)",exact:true}).fill("9");
    if(width<768){
      await canvas.evaluate(el=>el.scrollIntoView({block:"center"}));
      await page.screenshot({path:process.env.DESIGN_MEASURE_PREVIEW_DIR+"/Sewsiness-Clean-Drawing-Mobile.png"});
      await page.getByRole("button",{name:"Measurements",exact:true}).click();
      await page.getByRole("region",{name:"Design measurements"}).waitFor();
      await page.screenshot({path:process.env.DESIGN_MEASURE_PREVIEW_DIR+"/Sewsiness-Separate-Measurements-Mobile.png"});
    }else{
      await page.evaluate(()=>window.scrollTo(0,0));
      await page.setViewportSize({width,height:1010});
      await page.screenshot({path:process.env.DESIGN_MEASURE_PREVIEW_DIR+"/Sewsiness-Separate-Measurements-Desktop.png"});
    }
   }
   console.log(width+"px: blank drawing, undo/redo, fabric pattern, tint, save/reopen, isolated writes passed");
   await page.close();
  }
 }finally{await browser.close();}
})().catch(err=>{console.error(err);process.exitCode=1;});
