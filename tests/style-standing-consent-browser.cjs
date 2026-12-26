const assert=require("node:assert/strict"),{chromium}=require("playwright"),{accountConsentFixture}=require("./fixture-account-consent.cjs");
const base=new URL(process.env.STUDIO_TEST_URL||"http://127.0.0.1:3309");assert.equal(base.hostname,"127.0.0.1");
(async()=>{const browser=await chromium.launch({headless:true,executablePath:process.env.STUDIO_TEST_CHROMIUM,args:["--no-sandbox","--use-fake-device-for-media-stream","--use-fake-ui-for-media-stream"]});try{
 for(const [width,height] of [[390,820],[1440,950]]){
  const context=await browser.newContext({viewport:{width,height},deviceScaleFactor:1,isMobile:width<768,hasTouch:width<768,reducedMotion:"reduce",serviceWorkers:"block",permissions:["microphone"]});const page=await context.newPage();
  await page.addInitScript(()=>{window.SpeechRecognition=undefined;if(window.speechSynthesis){window.speechSynthesis.getVoices=()=>[];window.speechSynthesis.speak=()=>{throw Error("No audio expected")};window.speechSynthesis.cancel=()=>{};}});
  try{
   const user={id:"fixture-owner",role:"madam",fullName:"Example Owner",email:"owner@example.invalid",shopId:"fixture-studio",shop:{id:"fixture-studio",name:"Example Atelier",currency:"GHS",plan:"enterprise"}},customer={id:"fixture-customer",name:"Example customer",phone:"",email:""};
   const keys=["dashboard","orders","payments","customers","board","fittings","tasks","team","settings","costing","quote","style-assist","messages","projection","assets","contacts","asset-register","accra-runs","community","curriculum","webinars","progress","portfolio","certificate"],enabled=Object.fromEntries(keys.map(k=>[k,true])),access=Object.fromEntries(keys.map(k=>[k,{view:true,edit:true}]));
   const settings={currency:"GHS",studioName:"Example Atelier"};
   const fixtures={"/api/auth/me":{user},"/api/menu-settings":enabled,"/api/role-access":{role:"madam",access},"/api/dashboard":{orders:[],payments:[],fittings:[],tasks:[],users:[],customers:[customer],settings,styleConcepts:[]},"/api/settings":settings,"/api/platform-settings":{},"/api/orders":[],"/api/customers":[customer],"/api/customers/fixture-customer":{customer,orders:[],measurements:[],feedback:[],styleConcepts:[]},"/api/plan":{plan:"enterprise"},"/api/auth/assistant-preferences":{available:false,memory:null,scope:"a".repeat(64)}};
   let standing=width===1440,revoked=false,concept=0,sketch=0,chat=0,guide=0;
   const consentRevision="11111111-1111-4111-8111-111111111111";
   const mockSketch="data:image/svg+xml,"+encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100"><rect width="100" height="100" fill="#800020"/></svg>');
   await page.route("**/*",async route=>{
    const req=route.request(),url=new URL(req.url());if(url.origin!==base.origin)return route.abort();
    if(url.pathname==="/api/auth/account-consent")return route.fulfill({json:accountConsentFixture(user,{standing,design:standing,adult:!revoked,revision:revoked?"22222222-2222-4222-8222-222222222222":consentRevision})});
    if(url.pathname==="/api/style-assist/status")return route.fulfill({json:{conversationEnabled:true,plan:"trial",textProvider:"cloudflare",imageProvider:"cloudflare",period:"entire trial",imagePeriod:"trial month 1 of 3",textReady:true,imageReady:true,textRemaining:9,imageRemaining:3,consentRequired:revoked}});
    if(url.pathname==="/api/style-assist/conversation"){
     if(req.method()==="GET")return route.fulfill({json:{enabled:true,provider:"cloudflare",textRemaining:9}});
     assert.equal(req.postDataJSON().consent,true);assert.equal(req.headers()["x-sewsiness-standing-revision"],standing?consentRevision:undefined);chat++;return route.fulfill({json:{reply:"A round neckline."}});
    }
    if(url.pathname==="/api/style-assist/generate"){
     const data=req.postDataJSON();assert.equal(data.request.garmentType,"Dress");if(data.mode==="guide")guide++;else{assert.equal(data.consent,true);assert.equal(req.headers()["x-sewsiness-standing-revision"],standing?consentRevision:undefined);concept++;}
     return route.fulfill({json:{source:data.mode,dataConfidence:"Good",confidenceNote:"Review fit.",concepts:[{conceptName:"Example dress",silhouette:"A-line",neckline:"Round",sleeveStyle:"Short",length:"Midi",fabric:"Cotton",colour:"Burgundy",detailing:"Clean seams",embellishment:"None",whyThisMayWork:"Practical",fitConsiderations:"Review",designDirection:"Simple"}]}});
    }
    if(url.pathname==="/api/style-assist/visualize"){assert.equal(req.postDataJSON().consent,true);assert.equal(req.headers()["x-sewsiness-standing-revision"],standing?consentRevision:undefined);sketch++;return route.fulfill({json:{imageUrl:mockSketch}});}
    if(url.pathname==="/api/auth/studio-activity")return route.fulfill({json:{ok:true}});
    if(!["GET","HEAD"].includes(req.method()))return route.abort();if(!url.pathname.startsWith("/api/"))return route.continue();return route.fulfill({json:fixtures[url.pathname]??[]});
   });
   await page.goto(new URL("/app",base).href);if(width<768)await page.getByRole("button",{name:"Workspace menu",exact:true}).click();await page.getByRole("button",{name:"Style assist",exact:true}).click();await page.getByRole("combobox",{name:"Choose a customer"}).click();await page.getByRole("option",{name:/Example customer/}).click();
   await page.getByLabel(/Garment Type/).fill("Dress");
   const generate=page.getByRole("button",{name:"Generate AI concepts"}),consent=page.getByLabel(/I have permission to send the non-identifying garment description/);
   if(standing){await page.getByText(/Your saved Cloudflare permission covers concepts and sketches/).waitFor();assert.equal(await consent.count(),0);assert.ok(await generate.isEnabled());revoked=true;await generate.click();await page.getByRole("alert").filter({hasText:/privacy choice changed/}).waitFor();assert.equal(concept,0);revoked=false;await page.reload();await page.getByRole("button",{name:"Style assist",exact:true}).click();await page.getByRole("combobox",{name:"Choose a customer"}).click();await page.getByRole("option",{name:/Example customer/}).click();await page.getByLabel(/Garment Type/).fill("Dress");await page.getByText(/Your saved Cloudflare permission covers concepts and sketches/).waitFor();}
   else{assert.equal(await generate.isEnabled(),false);await consent.check();}
   if(process.env.STYLE_CAPTURE_DIR){await generate.scrollIntoViewIfNeeded();await page.screenshot({path:process.env.STYLE_CAPTURE_DIR+"/style-consent-"+width+".png"});}
   await generate.click();await page.getByText("Example dress",{exact:true}).waitFor();assert.equal(concept,1);
   await page.getByRole("button",{name:"Visualize concept",exact:true}).click();await page.getByAltText("Concept visualization for Example dress").waitFor();assert.equal(sketch,1);
   const stylist=page.getByRole("region",{name:"Talk to the stylist"});await stylist.getByRole("button",{name:/Talk to your stylist/}).click();const draft=stylist.getByRole("textbox",{name:"Your garment-only message"}),send=stylist.getByRole("button",{name:"Send to stylist"}),chatConsent=stylist.getByLabel(/I reviewed the text/);await draft.fill("Suggest a modest neckline.");
   if(standing){await stylist.getByText(/Your saved Cloudflare permission covers garment advice/).waitFor();assert.equal(await chatConsent.count(),0);assert.ok(await send.isEnabled());}else{assert.equal(await send.isEnabled(),false);await chatConsent.check();}
   await send.click();await stylist.getByText("A round neckline.",{exact:false}).waitFor();assert.equal(chat,1);assert.equal(guide,0);
   console.log(width+"px: concepts, sketches and stylist with manual or exact standing purpose, stale withdrawal blocks, no live provider");
  }finally{await context.close();}
 }
}finally{await browser.close();}})().catch(e=>{console.error(e);process.exitCode=1});
