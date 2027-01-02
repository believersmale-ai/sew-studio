const { dismissSeasonalGreeting } = require("./fixture-dismiss-new-year.cjs");
const {accountConsentFixture}=require("./fixture-account-consent.cjs");
const assert = require("node:assert/strict");
const {chromium}=require("playwright");
const base=new URL(process.env.STUDIO_TEST_URL||"http://127.0.0.1:3253");
assert.equal(base.hostname,"127.0.0.1");
// Synthetic local-only API fixtures; no real AI calls or data writes.
(async()=>{
const browser=await chromium.launch({headless:true,executablePath:process.env.STUDIO_TEST_CHROMIUM,args:["--no-sandbox","--disable-dev-shm-usage"]});
try{
 for(const [width,height] of [[320,700],[390,780],[768,850],[1440,900]]){
  const phone=width<1024;
  const audience=process.env.STYLE_AUDIENCE==="menswear"?"menswear":width===320||width===768?"menswear":"womenswear";
  const garment=audience==="menswear"?"Kaftan":"Evening dress";
  const audienceLabel=audience==="menswear"?"Menswear":"Womenswear";
  const conceptName=audience==="menswear"?"Tailored kaftan":"Tailored evening dress";
  const page=await browser.newPage({viewport:{width,height},deviceScaleFactor:1,isMobile:phone,hasTouch:phone,reducedMotion:"reduce",serviceWorkers:"block"});await dismissSeasonalGreeting(page);
  try{
   await page.addInitScript(()=>{window.SpeechRecognition=undefined;if(window.speechSynthesis){window.speechSynthesis.getVoices=()=>[];window.speechSynthesis.speak=()=>{throw Error("No audio expected")};window.speechSynthesis.cancel=()=>{};}});
   const studioName=width===320?"A Long Example Studio Name":"Example Atelier";
   const user={id:"fixture-owner",role:"madam",fullName:"Sample Owner",email:"owner@example.invalid",shopId:"synthetic-studio",shop:{id:"synthetic-studio",name:studioName,currency:"GHS",plan:"enterprise"}};
   const customer={id:"fixture-customer",name:"Sample customer",phone:"",email:"",customerType:"Regular",preferredStyles:"Classic, Minimalist",favouriteColours:"Burgundy, Gold",coloursToAvoid:"Lime",favouriteFabrics:"Cotton, linen",preferredFit:"Relaxed tailored"};
   const month=new Date().toISOString().slice(0,7);
   const order={id:"sample-order",garmentDesign:"Sample garment",customer,status:"In Production",createdAt:month+"-01T10:00:00Z",orderDate:month+"-01",sellingPrice:1500,fabricCost:300,labourCost:150,otherCost:50,overheadAmountSnapshot:100,payments:[]};
   const second={...order,id:"sample-order-2",garmentDesign:"Sample evening dress",status:"Completed",sellingPrice:1200};
   const missing={...order,id:"sample-order-3",garmentDesign:"Sample future design",status:"Confirmed",sellingPrice:700,fabricCost:0,labourCost:0,otherCost:0,overheadAmountSnapshot:0};
   const settings={currency:"GHS",studioName};
   const keys=["dashboard","orders","payments","customers","board","fittings","tasks","team","settings","costing","quote","style-assist","messages","projection","assets","contacts","asset-register","accra-runs","community","curriculum","webinars","progress","portfolio","certificate"];
   const enabled=Object.fromEntries(keys.map(k=>[k,true]));
   const access=Object.fromEntries(keys.map(k=>[k,{view:true,edit:true}]));
   let needsSetup=width===390, savedText=width===1440||width===768,savedDesign=width===1440;const wrongProvider=width===320;let revoked=false,aiRequests=0,setupWrites=0;
   const fixtures={"/api/auth/me":{user},"/api/menu-settings":enabled,"/api/role-access":{role:"madam",access},"/api/dashboard":{orders:[order,second,missing],payments:[],fittings:[],tasks:[],users:[],customers:[customer],settings,styleConcepts:[]},"/api/settings":settings,"/api/platform-settings":{},"/api/orders":[order,second,missing],"/api/customers":[customer],"/api/customers/fixture-customer":{customer,orders:[order],measurements:[{id:"fixture-measurement",dateTaken:"2026-12-20",unit:"in",bust:36,waist:30,hip:39}],feedback:[],styleConcepts:[]},"/api/style-assist/status":{conversationEnabled:false,plan:"trial",textProvider:wrongProvider?"openai":"cloudflare",imageProvider:wrongProvider?"openai":"cloudflare",period:"entire trial",imagePeriod:"trial month 1 of 3",textReady:true,imageReady:true,textRemaining:9,imageRemaining:3},"/api/plan":{plan:"enterprise"}};
   let rejectFirstAI=true, mockedWrites=0, mockedPatches=0, unexpectedWrites=0, savedConcepts=[];
   const detail=fixtures["/api/customers/fixture-customer"];
   const garmentPath=audience==="menswear"?
     '<path d="M108 66 L74 84 L42 143 L79 161 L96 129 L92 349 L188 349 L184 129 L201 161 L238 143 L206 84 L172 66 L140 94 Z" fill="#800020" stroke="#c19a5b" stroke-width="4"/><path d="M140 95 V275 M126 125 H154" fill="none" stroke="#c19a5b" stroke-width="4"/>':
     '<path d="M110 65 L80 91 L55 143 L83 160 L103 126 L113 199 L50 350 L230 350 L167 199 L177 126 L197 160 L225 143 L200 91 L170 65 L140 100 Z" fill="#800020" stroke="#c19a5b" stroke-width="4"/><path d="M113 199 H167" stroke="#d5a861" stroke-width="7"/>';
   const mockSketch="data:image/svg+xml,"+encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="280" height="420" viewBox="0 0 280 420"><rect width="280" height="420" fill="#fcf8f4"/>'+garmentPath+'</svg>');
   await page.route("**/*",async route=>{
     const req=route.request(),url=new URL(req.url());
     if(url.origin!==base.origin)return route.abort();
     assert.ok(!["/api/style-assist/conversation","/api/auth/assistant-preferences"].includes(url.pathname),"Disabled conversation does not mount or query preferences");
     if(url.pathname==="/api/auth/account-consent"){
       if(req.method()==="PUT"){
         assert.equal(needsSetup,true);const body=req.postDataJSON();
         assert.equal(body.expectedRevision,null);assert.equal(body.consent.termsAccepted,true);assert.equal(body.consent.privacyAcknowledged,true);assert.equal(body.consent.adultConfirmed,true);
         assert.deepEqual(body.consent.choices,{aiText:true,aiDesign:true,cloudAudio:false,automaticTurns:false,privateMemory:false});
         needsSetup=false;savedText=true;savedDesign=true;setupWrites++;
       }
       const state=accountConsentFixture(user,{standing:savedText||wrongProvider,design:savedDesign||wrongProvider,adult:!revoked&&!needsSetup,revision:revoked?"22222222-2222-4222-8222-222222222222":"11111111-1111-4111-8111-111111111111"});
       if(needsSetup){state.record=null;state.policiesCurrent=false;state.aiCurrent=false;}
       if(width===390&&setupWrites){state.record.choices.cloudAudio=false;state.record.choices.automaticTurns=false;state.choices.cloudAudio=false;state.choices.automaticTurns=false;}
       return route.fulfill({json:state});
     }
     if(url.pathname==="/api/style-assist/status")return route.fulfill({json:{...fixtures[url.pathname],consentRequired:needsSetup||revoked}});
     if(req.method()==="POST" && url.pathname==="/api/style-assist/generate"){
       const data=req.postDataJSON();assert.equal(data.customerId,"fixture-customer");assert.equal(data.request.garmentType,garment);assert.equal(data.request.garmentAudience,audience);
       if(data.mode==="ai"){
         aiRequests++;assert.equal(data.consent,true);assert.equal(req.headers()["x-sewsiness-standing-revision"],savedText?"11111111-1111-4111-8111-111111111111":undefined);
         if(rejectFirstAI){rejectFirstAI=false;return route.fulfill({status:503,json:{error:"The AI service could not respond. Try again later."}});}
       }
       assert.equal(Object.keys(data.request).some(k=>["name","measurements","phone","email"].includes(k)),false);
       return route.fulfill({json:{source:data.mode,dataConfidence:"Good",confidenceNote:"Review measurements with the customer.",concepts:[{conceptName,silhouette:audience==="menswear"?"Straight tailored":"A-line",neckline:audience==="menswear"?"Round collar":"Boat",sleeveStyle:"Three-quarter",length:"Midi",fabric:"Cotton",colour:"Burgundy",detailing:"Clean seams",embellishment:"Gold trim",whyThisMayWork:"A balanced silhouette with a comfortable fit.",fitConsiderations:"Confirm ease separately.",designDirection:"Keep structure at the shoulders."}]}});
     }
     if(req.method()==="POST"&&url.pathname==="/api/style-assist/visualize"){
       const data=req.postDataJSON();assert.equal(data.consent,true);assert.equal(req.headers()["x-sewsiness-standing-revision"],savedDesign?"11111111-1111-4111-8111-111111111111":undefined);
       if(data.concept.conceptName==="Stored collection concept"){
         assert.equal(data.concept.garmentAudience,"menswear");assert.equal(data.concept.garmentType,"Agbada");
       }else{
         assert.equal(data.concept.conceptName,conceptName);assert.equal(data.concept.garmentAudience,audience);assert.equal(data.concept.garmentType,garment);
       }
       assert.ok(!("customerId" in data));assert.ok(!("measurements" in data.concept));
       return route.fulfill({json:{imageUrl:mockSketch}});
     }
     if(req.method()==="POST"&&url.pathname==="/api/style-concepts"){
       const draft=req.postDataJSON();assert.equal(draft.customerId,"fixture-customer");assert.equal(draft.garmentType,garment);assert.ok(draft.designDirection.endsWith("[Studio garment collection: "+audienceLabel+"]"));assert.ok(["Approved","Rejected"].includes(draft.status));mockedWrites++;
       const saved={...draft,id:"fixture-concept-"+mockedWrites};savedConcepts.push(saved);
       if(mockedWrites===1) savedConcepts.push({id:"fixture-saved-unvisualized",conceptName:"Stored collection concept",garmentType:"Agbada",designDirection:"Keep the cut simple.\n[Studio garment collection: Menswear]",silhouette:"Relaxed straight",status:"Approved"});
       detail.styleConcepts=savedConcepts;
       return route.fulfill({json:saved});
     }
     if(req.method()==="PATCH"&&url.pathname==="/api/style-concepts/fixture-saved-unvisualized"){
       const data=req.postDataJSON();assert.equal(data.imageUrl,mockSketch);mockedPatches++;
       const saved=savedConcepts.find(c=>c.id==="fixture-saved-unvisualized");saved.imageUrl=data.imageUrl;return route.fulfill({json:saved});
     }
     if(!["GET","HEAD"].includes(req.method())){if(!["/api/auth/studio-activity","/api/studio-release"].includes(url.pathname))unexpectedWrites++;return route.abort();}
     if(!url.pathname.startsWith("/api/"))return route.continue();
     return route.fulfill({json:fixtures[url.pathname]??[]});
   });
   await page.goto(new URL("/app",base).href);
   async function openStyleAssist(){
     if(phone)await page.getByRole("button",{name:"Workspace menu",exact:true}).click();
     const navigation=page.getByRole("navigation",{name:phone?"Workspace destinations":"Primary",exact:true});
     await navigation.getByRole("button",{name:"Style assist",exact:true}).click();
   }
   await openStyleAssist();
   await page.getByRole("combobox",{name:"Choose a customer"}).click();
   await page.getByRole("option",{name:/Sample customer/}).click();
   assert.equal(await page.getByRole("region",{name:"Talk to the stylist"}).count(),0);
   const any=page.getByRole("button",{name:"Any",exact:true}),unisex=page.getByRole("button",{name:"Unisex",exact:true});
   assert.equal(await any.getAttribute("aria-pressed"),"true");
   await unisex.click();assert.equal(await unisex.getAttribute("aria-pressed"),"true");assert.match(await page.locator("#sa-garment").getAttribute("placeholder"),/Shirt/);
   const category=page.getByRole("button",{name:audienceLabel,exact:true});
   await category.click();assert.equal(await category.getAttribute("aria-pressed"),"true");
   assert.match(await page.locator("#sa-garment").getAttribute("placeholder"),audience==="menswear"?/Kaftan/:/Kaba and slit/);
   await page.getByRole("button",{name:audience==="menswear"?"Use Kaftan":"Use Dress",exact:true}).click();
   assert.equal(await page.locator("#sa-garment").inputValue(),audience==="menswear"?"Kaftan":"Dress");
   await page.getByLabel(/Garment Type/).fill(garment);
   assert.equal(await page.getByPlaceholder("Wedding Guest, Corporate Event…").isVisible(),false);
   const details=page.locator("summary").filter({hasText:"Add details (optional)"});
   if(process.env.STYLE_CAPTURE_DIR){
     await page.evaluate(()=>{document.activeElement?.blur();window.scrollTo(0,0);});
     await page.screenshot({path:process.env.STYLE_CAPTURE_DIR+"/"+width+"-beginner.png",fullPage:false});
     await page.screenshot({path:process.env.STYLE_CAPTURE_DIR+"/"+width+"-beginner-full.png",fullPage:true});
   }
   await details.click();
   await page.getByPlaceholder("Wedding Guest, Corporate Event…").fill("Wedding guest");
   const root=process.env.STYLE_CAPTURE_DIR;
   await page.evaluate(()=>document.fonts.ready);
   // Strip the Next.js local-dev indicator only, not application UI.
   await page.addStyleTag({content:"nextjs-portal { display: none !important; }"});
   await page.evaluate(()=>window.scrollTo(0,0));
   const summary=page.getByText("Customer style reference",{exact:true});
   await summary.waitFor();await summary.focus();await page.keyboard.press("Enter");
   await page.getByText("36 in",{exact:true}).waitFor();
   await summary.focus();await page.keyboard.press("Enter");
   assert.equal(await page.getByText("36 in",{exact:true}).isVisible(),false);
   for(const label of ["Garment Type","Occasion","Desired Look","Season","Budget (GHS)","Fabric Available","Colour Preference","Designer Direction"]){const field=page.getByLabel(label,{exact:label!=="Garment Type"});assert.ok(await field.isVisible(),label);const b=await field.boundingBox();assert.ok(b.height>=44&&b.width>=44,label+" target size");}
   const workflow=page.getByRole("list",{name:"Style Assist workflow"});
   assert.equal(await workflow.getByRole("listitem").count(),3);
   await workflow.getByRole("button",{name:"Get ideas",exact:true}).click();
   assert.equal(await page.evaluate(()=>document.activeElement?.id),"style-get-ideas");
   await workflow.getByRole("button",{name:"Describe",exact:true}).click();
   assert.equal(await page.evaluate(()=>document.activeElement?.id),"style-describe");
   await details.click();
   assert.equal(await page.getByPlaceholder("Wedding Guest, Corporate Event…").isVisible(),false);
   assert.equal(await page.getByPlaceholder("Wedding Guest, Corporate Event…").inputValue(),"Wedding guest");

   assert.ok(await page.getByText("Remaining · trial month 1 of 3",{exact:true}).isVisible());
   assert.ok(await page.getByText("Remaining · entire trial",{exact:true}).isVisible());
   if(root){
     await page.evaluate(()=>{document.activeElement?.blur();window.scrollTo(0,0);});
     await page.screenshot({path:root+"/"+width+".png",fullPage:false});
     await page.screenshot({path:root+"/"+width+"-full.png",fullPage:true});
     await page.getByRole("heading",{name:"AI allowance",exact:true}).scrollIntoViewIfNeeded();
     await page.screenshot({path:root+"/"+width+"-allowance.png",fullPage:false});
   }
   const metrics=await page.evaluate(()=>({width:document.documentElement.scrollWidth,viewport:innerWidth,heading:document.querySelector("h1")?.textContent,garmentY:document.querySelector("#sa-garment").getBoundingClientRect().top}));
   assert.ok(metrics.width<=width+1);
   const generate=page.getByRole("button",{name:"Generate AI concepts"});
   const consent=page.getByLabel(/I have permission to send the non-identifying garment description/);
   if(needsSetup){
     assert.equal(await generate.isEnabled(),false);
     await page.getByRole("button",{name:"Set up AI access",exact:true}).click();
     const editor=page.getByRole("region",{name:"Privacy and AI permissions"});
     await editor.getByText("No personal consent receipt is on file.",{exact:false}).waitFor();
     const required=editor.getByRole("checkbox",{name:/I accept the Terms of Use/});const adult=editor.getByRole("checkbox",{name:/I confirm I am 18/});
     const text=editor.getByRole("checkbox",{name:/AI text and garment advice/}),design=editor.getByRole("checkbox",{name:/AI garment illustrations/});
     assert.equal(await required.isChecked(),false);assert.equal(await adult.isChecked(),false);assert.equal(await text.isChecked(),false);assert.equal(await text.isEnabled(),false);assert.equal(await design.isChecked(),false);assert.equal(setupWrites,0);
     if(root){await editor.scrollIntoViewIfNeeded();await page.screenshot({path:root+"/"+width+"-privacy-setup.png",fullPage:false});}
     await required.check();await adult.check();await text.check();await design.check();
     await editor.getByRole("button",{name:"Save privacy choices",exact:true}).click();
     await page.getByText(/Your saved Cloudflare permission covers concepts and sketches/).waitFor();
     assert.equal(setupWrites,1);
     await page.locator("#style-ai-permission").getByRole("button",{name:"Close",exact:true}).click();
     assert.equal(await generate.isEnabled(),true);
     assert.equal(await page.locator("#sa-garment").inputValue(),garment);
   }
   if(savedText){await page.getByText(/Your saved Cloudflare permission covers/).waitFor();assert.ok(await generate.isEnabled());if(savedDesign)assert.equal(await consent.count(),0);else await consent.check();}
   else{assert.equal(await generate.isEnabled(),false);await consent.check();assert.ok(await generate.isEnabled());}
   if(width===1440){revoked=true;await generate.click();await page.getByRole("alert").filter({hasText:/privacy choice changed/}).waitFor();assert.equal(aiRequests,0);revoked=false;await page.reload();await openStyleAssist();await page.getByRole("combobox",{name:"Choose a customer"}).click();await page.getByRole("option",{name:/Sample customer/}).click();await page.getByRole("button",{name:audienceLabel,exact:true}).click();await page.getByLabel(/Garment Type/).fill(garment);await page.locator("summary").filter({hasText:"Add details (optional)"}).click();await page.getByPlaceholder("Wedding Guest, Corporate Event…").fill("Wedding guest");await page.getByText(/Your saved Cloudflare permission covers concepts and sketches/).waitFor();}
   await generate.click();
   await page.getByRole("alert").filter({hasText:"Your brief is still here."}).waitFor();
   assert.equal(await page.getByRole("textbox",{name:/Garment Type/}).inputValue(),garment);
   await generate.click();
   await page.getByText(conceptName,{exact:true}).waitFor();
   await page.getByRole("button",{name:"Visualize concept",exact:true}).scrollIntoViewIfNeeded();
   if(root)await page.screenshot({path:root+"/"+width+"-result.png",fullPage:false});
   const result=page.getByRole("button",{name:"Visualize concept",exact:true});
   await result.waitFor();assert.ok(await result.isEnabled());
   for(const label of ["Approve","Reject","Convert to Order"]){await page.getByRole("button",{name:label,exact:true}).waitFor();}
   // Alter the editable brief after generation. A draft's visualization must
   // retain original explicitly selected garment audience and type.
   await unisex.click();await page.getByLabel(/Garment Type/).fill("Jacket");
   await result.click();
   await page.getByAltText("Concept visualization for "+conceptName).waitFor();
   assert.ok(await page.getByText("AI visual · Design inspiration only, not a sewing-ready pattern.",{exact:true}).isVisible());
   if(root){
     const visual=page.getByAltText("Concept visualization for "+conceptName);
     await visual.evaluate(el=>el.scrollIntoView({block:"center"}));
     await page.waitForFunction(text=>Array.from(document.images).find(i=>i.alt===text)?.complete,"Concept visualization for "+conceptName);
     await page.screenshot({path:root+"/"+width+"-visual.png",fullPage:false});
   }
   await page.getByRole("button",{name:"Approve",exact:true}).click();
   await page.getByText("Saved Concepts",{exact:false}).waitFor();
   assert.equal(mockedWrites,1);
   // The currently edited brief is Unisex / Jacket. The saved concept's
   // sketch must instead use its own saved Menswear / Agbada description.
   await page.getByRole("button",{name:"Visualize concept",exact:true}).click();
   await page.getByAltText("Concept visualization for Stored collection concept").waitFor();
   assert.equal(mockedPatches,1);
   await category.click();await page.getByLabel(/Garment Type/).fill(garment);
   if(await consent.count())await consent.uncheck();
   await page.getByRole("button",{name:"Free style guide (not AI)",exact:true}).click();
   await page.getByText("Style guide (not AI-generated)",{exact:false}).waitFor();
   if(!savedDesign){
     const guideSketch=page.getByRole("button",{name:"Visualize concept",exact:true});
     await guideSketch.waitFor();assert.equal(await guideSketch.isEnabled(),false);
     await page.getByText("Review AI garment permission in your brief.",{exact:true}).waitFor();
     await page.getByRole("button",{name:"Review sketch permission",exact:true}).click();
     assert.equal(await page.evaluate(()=>document.activeElement?.id),"style-ai-permission");
   }
   await page.getByRole("button",{name:"Reject",exact:true}).click();
   await page.getByRole("button",{name:"Too bold",exact:true}).click();
   await page.getByRole("button",{name:"Confirm Dismiss",exact:false}).click();
   await page.getByRole("button",{name:"Reject",exact:true}).waitFor({state:"hidden"});
   assert.equal(mockedWrites,2);
   await page.getByRole("heading",{name:conceptName,exact:true}).locator("xpath=../../..").getByRole("button",{name:"Convert to Order",exact:true}).click();
   await page.getByRole("heading",{name:/New order/i}).first().waitFor();
   const orderGarment=page.getByPlaceholder("Silhouette, fabric, colour, detailing…");
   await orderGarment.waitFor();
   assert.ok((await orderGarment.inputValue()).startsWith(conceptName),"correct original concept is prefilled, not current brief");
   assert.equal(unexpectedWrites,0);
   console.log(width+"px "+audience+" "+JSON.stringify(metrics));
  }finally{await page.close()}
 }
}finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
