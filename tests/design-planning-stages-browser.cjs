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
   const customer={id:customerId,name:"Sample customer",phone:"",email:""};
   fixtures["/api/customers"]=[customer];
   fixtures["/api/customers/"+customerId]={customer,orders:[],measurements:[],feedback:[],styleConcepts:[concept]};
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
   const nav=page.getByRole("navigation",{name:width<1024?"Primary mobile navigation":"Primary",exact:true});
   await nav.getByRole("button",{name:"Orders",exact:true}).click();
   await page.getByRole("button",{name:"Design planner",exact:true}).click();

   const dir=process.env.DESIGN_STAGE_PREVIEW_DIR;
   async function capture(name){if(!dir)return;await page.evaluate(()=>{document.activeElement?.blur();window.scrollTo(0,0);document.querySelector("[data-workspace-main]")?.scrollTo(0,0);});if(name==="08-Style-Assist-Transfer")await page.getByRole("button",{name:"Use in Design Planner",exact:true}).scrollIntoViewIfNeeded();
   await page.screenshot({path:dir+"/"+name+"-"+width+".png",style:"nextjs-portal{display:none!important}",fullPage:false});
    if(width<1024&&name!=="08-Style-Assist-Transfer"){
      const detailName={"01-Brief":"Design brief","02-Inspiration":"Inspiration","03-Direction":"Design direction","04-Materials":"Materials","05-Drawing-Setup":"Create drawing from plan","07-Review":"Review","09-Imported-Inspiration":"Inspiration"}[name];
      const detail=detailName?page.getByRole("region",{name:detailName,exact:true}):page.getByRole("img",{name:"front drawing canvas"});
      if(await detail.count()===1){await detail.scrollIntoViewIfNeeded();await detail.screenshot({path:dir+"/"+name+"-detail-"+width+".png",style:"nextjs-portal{display:none!important}"});}
    }}
   await page.getByRole("button",{name:"New design",exact:true}).click();
   const workflow=page.getByRole("navigation",{name:"Design workflow"});
   await page.getByRole("textbox",{name:"Design name",exact:true}).fill("Atelier evening collection");
   await page.getByRole("button",{name:"Womenswear",exact:true}).click();
   await page.getByRole("textbox",{name:"Occasion / use"}).fill("Formal evening event");
   await page.getByRole("textbox",{name:/Budget \/ target/}).fill("GHS 650");
   await page.getByRole("combobox",{name:"Associate customer"}).selectOption(customerId);
   await capture("01-Brief");
   if(width===390){await page.getByRole("combobox",{name:"Garment category"}).selectOption("Other");await workflow.getByRole("button",{name:"Drawing board",exact:true}).click();assert.equal(await page.getByRole("button",{name:"Create drawing",exact:true}).isEnabled(),false);await workflow.getByRole("button",{name:"Design brief",exact:true}).click();await page.getByRole("combobox",{name:"Garment category"}).selectOption("Dress");}
   await workflow.getByRole("button",{name:"Inspiration",exact:true}).click();
   await page.getByRole("textbox",{name:"Mood / inspiration notes"}).fill("Clean tailoring, sculptural neckline and contrast trim.");
   await capture("02-Inspiration");
   await workflow.getByRole("button",{name:"Design direction",exact:true}).click();
   await page.getByRole("textbox",{name:"Silhouette",exact:true}).fill("A-line");
   await page.getByRole("textbox",{name:"Fit / ease"}).fill("Tailored waist, relaxed hem");
   await page.getByRole("textbox",{name:"Neckline / collar"}).fill("Boat");
   await page.getByRole("textbox",{name:"Sleeve",exact:true}).fill("Set-in three-quarter");
   await page.getByRole("textbox",{name:"Front view direction"}).fill("Structured front with panel seams");
   await page.getByRole("textbox",{name:"Back view direction"}).fill("Concealed closure and clean lines");
   await capture("03-Direction");
   await workflow.getByRole("button",{name:"Materials",exact:true}).click();
   await page.getByRole("textbox",{name:"Fabric / material"}).fill("Cotton satin");
   await page.getByRole("textbox",{name:"Fabric required"}).fill("3 yards");
   await page.getByRole("textbox",{name:"Colourway notes"}).fill("Deep burgundy and warm gold");
   await page.getByRole("textbox",{name:"Trims / embellishments"}).fill("Gold edge trim, concealed zip");
   await page.getByLabel("Fabric picture file").setInputFiles({name:"fabric.png",mimeType:"image/png",buffer:picture});
   await page.getByText("Fabric swatch added. New outlines can use the pattern.").waitFor();
   await capture("04-Materials");
   await workflow.getByRole("button",{name:"Drawing board",exact:true}).click();
   const setup=page.getByRole("region",{name:"Create drawing from plan"});
   assert.equal(await setup.getByRole("combobox",{name:"Initial garment outline"}).inputValue(),"gown");
   await capture("05-Drawing-Setup");
   await setup.getByRole("button",{name:"Create drawing",exact:true}).click();
   await page.getByText(/Editable front and back outlines created/).waitFor();
   const canvas=page.getByRole("img",{name:"front drawing canvas"});
   assert.equal(await canvas.locator("[data-sketch-element]").count(),1);
   await page.getByText("Planned design specification",{exact:true}).waitFor();
   await capture("06-Technical-Drawing");
   await workflow.getByRole("button",{name:"Review",exact:true}).click();
   await page.getByRole("combobox",{name:"Studio design status"}).selectOption("review");
   await capture("07-Review");
   await page.getByRole("button",{name:"Save draft",exact:false}).click();
   await page.getByText("Design saved.",{exact:true}).waitFor();
   assert.ok(saved.document.planning.customerId===customerId);
   assert.equal(saved.document.planning.audience,"womenswear");
   assert.equal(saved.document.front.length,1);assert.equal(saved.document.back.length,1);
   assert.equal(saved.document.front[0].template,"gown");assert.equal(saved.document.reference,null);
   const priorFront=saved.document.front[0].id,priorBack=saved.document.back[0].id;
   await workflow.getByRole("button",{name:"Inspiration",exact:true}).click();
   await page.getByRole("button",{name:"Explore Style Assist",exact:true}).click();
   await page.getByRole("button",{name:"Use in Design Planner",exact:true}).waitFor();
   await page.getByRole("checkbox",{name:"Include existing sketch as an optional reference"}).check();
   await capture("08-Style-Assist-Transfer");
   await page.getByRole("button",{name:"Use in Design Planner",exact:true}).click();
   await page.getByText("Style Assist concept added as inspiration. Review it before saving.").waitFor();
   await page.getByRole("img",{name:"Design inspiration",exact:true}).waitFor();
   await capture("09-Imported-Inspiration");
   await page.getByRole("button",{name:"Save draft",exact:false}).click();
   await page.getByText("Design saved.",{exact:true}).waitFor();
   assert.equal(writes,2);assert.equal(unexpected,0);
   assert.equal(saved.document.planning.conceptName,concept.conceptName);
   assert.equal(saved.document.front[0].id,priorFront);assert.equal(saved.document.back[0].id,priorBack);
   assert.ok(saved.document.reference.startsWith("data:image/jpeg;base64,"));
   assert.equal(saved.document.planning.customerId,customerId);
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true);
   if(width===390){
     // A plan downgrade keeps saved design brief and drawings readable but never editable.
     user.shop.plan="trial";user.shop.trial_ends_at="2020-01-01T00:00:00Z";access.orders.edit=false;
     await page.reload();
     const readNav=page.getByRole("navigation",{name:"Primary mobile navigation",exact:true});
     await readNav.getByRole("button",{name:"Orders",exact:true}).click();
     await page.getByRole("button",{name:"Design planner",exact:true}).click();
     await page.getByRole("button",{name:/Atelier evening collection/}).click();
     await page.getByRole("navigation",{name:"Design workflow"}).getByRole("button",{name:"Design brief",exact:true}).click();
     const name=page.getByRole("textbox",{name:"Design name",exact:true});
     assert.equal(await name.inputValue(),"Atelier evening collection");assert.equal(await name.isEnabled(),false);
     assert.equal(await page.getByRole("button",{name:"Save draft",exact:false}).count(),0);
     await page.getByRole("navigation",{name:"Design workflow"}).getByRole("button",{name:"Inspiration",exact:true}).click();
     await page.getByText("Structured evening silhouette",{exact:true}).waitFor();
     assert.equal(await page.getByRole("button",{name:"Change image",exact:true}).isEnabled(),false);
     assert.equal(writes,2);assert.equal(unexpected,0);
   }
   console.log(width+"px professional planning: all stages, explicit create outline, saved project, scoped Style Assist reference return without AI, preserved drawing IDs; isolated synthetic writes");
   await page.close();
  }
 }finally{await browser.close();}
})().catch(err=>{console.error(err);process.exitCode=1;});
