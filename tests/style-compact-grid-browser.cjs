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
  for(const width of [390,768,1440]){
   const studioId=randomUUID(),ownerId=randomUUID(),customerId=randomUUID(),originalSetId=randomUUID(),latestSetId=randomUUID();
   const page=await browser.newPage({viewport:{width,height:950},deviceScaleFactor:1,isMobile:width<1024,hasTouch:width<1024,reducedMotion:"reduce",serviceWorkers:"block"});await dismissSeasonalGreeting(page);
   page.setDefaultTimeout(15000);
   const user={id:ownerId,role:"madam",fullName:"Fixture Owner",email:"fixture@example.invalid",shopId:studioId,shop:{id:studioId,name:"Example Atelier",currency:"GHS",plan:"enterprise"}};
   const enabled={dashboard:true,orders:true,board:true,customers:true,payments:true,"style-assist":true};
   const access=Object.fromEntries(Object.keys(enabled).map(k=>[k,{view:true,edit:true}]));
   const fixtures={"/api/auth/me":{user},"/api/menu-settings":enabled,"/api/role-access":{role:"madam",access},"/api/settings":{studioName:"Example Atelier",currency:"GHS"},"/api/platform-settings":{},"/api/dashboard":{orders:[],payments:[],fittings:[],tasks:[],users:[],customers:[]},"/api/orders":[],"/api/tasks":[],"/api/plan":{plan:"enterprise"}};
   const portrait=await sharp(Buffer.from('<svg width="240" height="320" xmlns="http://www.w3.org/2000/svg"><rect width="240" height="320" fill="#f8efe6"/><path d="M95 30 64 42 38 98 64 113 78 89 78 132 33 290 Q120 316 207 290 L162 132 162 89 176 113 202 98 176 42 145 30 120 54Z" fill="#800020" stroke="#bd955c" stroke-width="3"/><path d="M95 30 120 54 145 30 M78 132 H162 M98 138 78 296 M142 138 162 296" stroke="#eccb8d" fill="none" stroke-width="2"/></svg>')).jpeg().toBuffer();
   const concept={id:randomUUID(),conceptName:"Structured evening silhouette",garmentType:"Evening dress",silhouette:"A-line",neckline:"Boat",sleeveStyle:"Set-in sleeve",length:"Midi",fabric:"Cotton satin",colour:"Burgundy",detailing:"Panel seams",embellishment:"Gold trim",fitConsiderations:"Confirm ease from fit sample",designDirection:"Defined shoulders.\n[Studio garment collection: Womenswear]",imageUrl:"data:image/jpeg;base64,"+portrait.toString("base64"),status:"Approved"};
   const wrap=await sharp(Buffer.from('<svg width="240" height="320" xmlns="http://www.w3.org/2000/svg"><rect width="240" height="320" fill="#f7efe6"/><path d="M95 30 64 42 28 105 63 126 80 86 83 139 56 286 Q120 303 184 286 L157 139 160 86 177 126 212 105 176 42 145 30 120 63Z" fill="#263942" stroke="#b59a70" stroke-width="3"/><path d="M95 30 143 137 84 139 M83 139 H157 M112 140 144 293" stroke="#d8b978" fill="none" stroke-width="3"/></svg>')).jpeg().toBuffer();
   const flared=await sharp(Buffer.from('<svg width="240" height="320" xmlns="http://www.w3.org/2000/svg"><rect width="240" height="320" fill="#f7efe6"/><path d="M90 30 68 45 46 88 68 97 80 73 83 136 43 283 Q120 312 197 283 L157 136 160 73 172 97 194 88 172 45 150 30 143 65 97 65Z" fill="#bb8b56" stroke="#7c253b" stroke-width="3"/><path d="M97 65 H143 M83 136 H157 M98 137 83 295 M143 137 157 295" stroke="#7c253b" fill="none" stroke-width="4"/></svg>')).jpeg().toBuffer();
   const customer={id:customerId,name:"Sample customer",phone:"",email:""};
   fixtures["/api/customers"]=[customer];
   fixtures["/api/customers/"+customerId]={customer,orders:[],measurements:[],feedback:[],styleConcepts:[concept,{...concept,id:randomUUID(),conceptName:"Soft wrap silhouette",silhouette:"Wrap / relaxed",neckline:"V-neck",fabric:"Linen blend",colour:"Wine",detailing:"Wrap seam",designDirection:"Define waist and drape.",imageUrl:"data:image/jpeg;base64,"+wrap.toString("base64")},{...concept,id:randomUUID(),conceptName:"Panel-flared atelier dress",silhouette:"Panel-flared",neckline:"Square",fabric:"Cotton print",colour:"Burgundy and gold",detailing:"Princess panels",designDirection:"Clean seam finishing.",imageUrl:"data:image/jpeg;base64,"+flared.toString("base64")}]};
   fixtures["/api/style-assist/status"]={textReady:false,imageReady:false,plan:"enterprise",textRemaining:0,imageRemaining:0};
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
     if(req.method()==="PUT"){const draft=JSON.parse(req.postData());assert.equal(draft.studioId,studioId);assert.equal(draft.linkedOrderId,null);assert.equal(draft.revision,saved?.revision??null);writes++;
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

   const phone=width<1024;
   if(phone)await page.getByRole("button",{name:"Workspace menu",exact:true}).click();
   const navigation=page.getByRole("navigation",{name:phone?"Workspace destinations":"Primary",exact:true});
   await navigation.getByRole("button",{name:"Style assist",exact:true}).click();
   await page.getByRole("combobox",{name:"Choose a customer"}).click();
   await page.getByRole("option",{name:/Sample customer/}).click();
   const headings=["Structured evening silhouette","Soft wrap silhouette","Panel-flared atelier dress"];
   const dir=process.env.DESIGN_STAGE_PREVIEW_DIR;
   for(const h of headings)await page.getByRole("heading",{name:h,exact:true}).waitFor();
   assert.equal(await page.getByRole("button",{name:"Use in Design Planner",exact:true}).count(),3);
   if(dir){await page.evaluate(()=>document.querySelector("[data-workspace-main]")?.scrollTo(0,0));await page.screenshot({path:dir+"/10-Style-Assitant-Workspace-"+width+".png",style:"nextjs-portal{display:none!important}"});}
   if(width===1440){
     const boxes=await Promise.all(headings.map(h=>page.getByRole("heading",{name:h,exact:true}).boundingBox()));
     assert.ok(Math.max(...boxes.map(b=>b.y))-Math.min(...boxes.map(b=>b.y))<30,"all three compact concepts share a desktop row");
     assert.ok(boxes[0].x<boxes[1].x&&boxes[1].x<boxes[2].x,"desktop concept cards occupy separate columns");
     await page.getByText("Saved Concepts · 3",{exact:true}).evaluate(el=>{el.style.scrollMarginTop="80px";el.scrollIntoView({block:"start"});});
     if(dir)await page.screenshot({path:dir+"/11-Style-Concept-Grid-"+width+".png",style:"nextjs-portal{display:none!important}"});
     const expand=page.getByRole("button",{name:"Expand review: Structured evening silhouette",exact:true});await expand.click();
     const compact=page.getByRole("button",{name:"Compact view: Structured evening silhouette",exact:true});
     await compact.waitFor();assert.equal(await compact.getAttribute("aria-expanded"),"true");
     assert.ok(await page.getByRole("heading",{name:headings[0],exact:true}).locator("xpath=../../..").getByText("Confirm ease from fit sample",{exact:true}).isVisible());
     assert.equal(await page.getByRole("button",{name:"Use in Design Planner",exact:true}).count(),3);
     await page.getByRole("heading",{name:headings[0],exact:true}).locator("xpath=../../..").evaluate(el=>{el.style.scrollMarginTop="80px";el.scrollIntoView({block:"start"});});
     if(dir)await page.screenshot({path:dir+"/12-Style-Selected-Review-"+width+".png",style:"nextjs-portal{display:none!important}"});
     const enlarged=await page.getByRole("heading",{name:headings[0],exact:true}).boundingBox();assert.ok(enlarged.width>boxes[0].width*2,"selected review spans full width");
     await compact.click();assert.equal(await expand.getAttribute("aria-expanded"),"false");
   }
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
   assert.equal(unexpected,0);assert.equal(writes,0);
   console.log(width+"px: saved concepts/actions preserved, compact responsive layout, selected desktop review, zero provider requests or mutations");
   await page.close();
  }
 }finally{await browser.close();}
})().catch(err=>{console.error(err);process.exitCode=1;});
