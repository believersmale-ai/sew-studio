const assert=require("node:assert/strict"),{chromium}=require("playwright"),{createHash,randomUUID}=require("node:crypto");
const base=new URL(process.env.STUDIO_TEST_URL||"http://127.0.0.1:3295");assert.equal(base.hostname,"127.0.0.1");
const versions={terms:"2026-12-26.1",privacy:"2026-12-26.1",ai:"cloudflare-local-2026-12-26.1"},empty={aiText:false,aiDesign:false,cloudAudio:false,automaticTurns:false,privateMemory:false};
(async()=>{const browser=await chromium.launch({headless:true,executablePath:process.env.STUDIO_TEST_CHROMIUM,args:["--no-sandbox"]});try{
 for(const [width,height] of [[320,700],[390,820],[768,900],[1440,950]]){
 const page=await browser.newPage({viewport:{width,height},isMobile:width<768,hasTouch:width<768,reducedMotion:"reduce",serviceWorkers:"block"});page.setDefaultTimeout(15000);
 try{
 let signedIn=true,record=null,signups=[],writes=[],stale=false;
 const user={id:"sample-owner",role:"madam",fullName:"Example Owner",email:"owner@example.invalid",shopId:"sample-studio",shop:{id:"sample-studio",name:"Example Atelier",currency:"GHS",plan:"enterprise"}};
 let scope=createHash("sha256").update(`account-ai-consent:${user.id}:${user.shopId}`).digest("hex");
 const keys=["dashboard","orders","payments","customers","board","fittings","tasks","team","settings","costing","quote","style-assist","messages","projection","assets","contacts","asset-register","accra-runs","community","curriculum","webinars","progress","portfolio","certificate"],enabled=Object.fromEntries(keys.map(k=>[k,true])),access=Object.fromEntries(keys.map(k=>[k,{view:true,edit:true}]));
 const settings={currency:"GHS",studioName:"Example Atelier"},fixtures={"/api/menu-settings":enabled,"/api/role-access":{role:"madam",access},"/api/dashboard":{orders:[],payments:[],fittings:[],tasks:[],users:[],customers:[],settings,styleConcepts:[]},"/api/settings":settings,"/api/platform-settings":{},"/api/orders":[],"/api/customers":[],"/api/plan":{plan:"enterprise"},"/api/auth/assistant-preferences":{available:false,scope:"a".repeat(64),memory:null}};
 const state=()=>({scope,versions,record,policiesCurrent:!!record,aiCurrent:!!record,adultEligible:!!record?.adultConfirmed,choices:record?.adultConfirmed?record.choices:empty,eligibleRole:true});
 let cases=[],rightsWrites=[];
 const rightsScope=()=>createHash("sha256").update(`privacy-rights:${user.id}:${user.shopId}`).digest("hex");
 await page.route("**/*",async route=>{const req=route.request(),url=new URL(req.url());if(url.origin!==base.origin)return route.abort();
 if(url.pathname==="/api/auth/privacy-rights"){
 if(req.method()==="GET")return route.fulfill({json:{scope:rightsScope(),canRequestCustomerGuidance:user.role==="madam",requests:cases}});
 const b=req.postDataJSON();rightsWrites.push(b);assert.equal(b.scope,rightsScope());assert.equal(b.confirm,true);
 if(req.method()==="POST"){assert.deepEqual(Object.keys(b).sort(),["category","confirm","scope","subject","type"]);assert.equal(b.subject,"self");assert.equal(b.type,"access");assert.equal(b.category,"account_profile");const existing=cases.find(c=>c.status==="received");if(existing)return route.fulfill({json:{request:existing,created:false}});const now=new Date().toISOString(),record={id:randomUUID(),revision:randomUUID(),subject:b.subject,type:b.type,category:b.category,status:"received",createdAt:now,updatedAt:now};cases.push(record);return route.fulfill({json:{request:record,created:true}});}
 assert.equal(req.method(),"PATCH");assert.deepEqual(Object.keys(b).sort(),["confirm","id","revision","scope"]);assert.equal(b.id,cases[0].id);assert.equal(b.revision,cases[0].revision);cases[0]={...cases[0],revision:randomUUID(),status:"withdrawn"};return route.fulfill({json:{request:cases[0]}});}
 if(url.pathname==="/api/auth/me")return route.fulfill({json:{user:signedIn?user:null}});
 if(url.pathname==="/api/auth/register"&&req.method()==="POST"){const b=req.postDataJSON();signups.push(b);assert.equal(b.consent.termsAccepted,true);assert.equal(b.consent.privacyAcknowledged,true);assert.deepEqual(b.consent.versions,versions);assert.equal(b.shopName,"Example Atelier");assert.equal(b.fullName,"Example Owner");assert.equal(b.email,"owner@example.invalid");assert.ok(b.registration&&b.currency==="GHS");return route.fulfill({status:409,json:{error:"Synthetic registration only; no account created"}});}
 if(url.pathname==="/api/auth/account-consent"){if(req.method()==="GET")return route.fulfill({json:state()});const b=req.postDataJSON();writes.push({method:req.method(),body:b});assert.equal(b.scope,scope);assert.equal(b.expectedRevision,record?.revision??null);if(stale)return route.fulfill({status:409,json:{error:"Your privacy choices changed"}});if(req.method()==="PUT"){assert.equal(b.consent.termsAccepted,true);assert.equal(b.consent.privacyAcknowledged,true);assert.equal(b.consent.adultConfirmed,true);record={revision:randomUUID(),termsVersion:versions.terms,privacyVersion:versions.privacy,aiVersion:versions.ai,adultConfirmed:true,choices:b.consent.choices,recordedAt:new Date().toISOString()};}else if(req.method()==="DELETE"){record={...record,revision:randomUUID(),adultConfirmed:false,choices:empty,recordedAt:new Date().toISOString()};}else throw Error("unexpected request");return route.fulfill({json:state()});}
 if(req.method()==="POST"&&url.pathname==="/api/auth/studio-activity")return route.fulfill({json:{ok:true}});
 if(!["GET","HEAD"].includes(req.method()))return route.abort();if(!url.pathname.startsWith("/api/"))return route.continue();return route.fulfill({json:fixtures[url.pathname]??[]});});
 await page.goto(new URL("/app",base).href);await page.getByRole("heading",{name:"Dashboard",exact:true}).waitFor();
 await page.getByRole("button",{name:"Account menu"}).click();await page.getByRole("menuitem",{name:"My profile"}).click();
 const panel=page.getByRole("region",{name:"Privacy rights requests"});
 await panel.getByRole("button",{name:/Privacy rights requests/}).click();await panel.getByText("No privacy rights requests yet.").waitFor();
 const who=panel.getByLabel("Who is the request about?"),type=panel.getByLabel("Request type"),category=panel.getByLabel("Information category"),confirm=panel.getByRole("checkbox",{name:/I am submitting this review request/}),submit=panel.getByRole("button",{name:"Submit review request"});
 await who.selectOption("studio_customer_guidance");assert.equal(await type.locator("option[value=close_account]").count(),0);assert.equal(await category.inputValue(),"studio_customer_records");await who.selectOption("self");assert.equal(await category.inputValue(),"account_profile");
 assert.equal(await submit.isEnabled(),false);assert.equal(rightsWrites.length,0);
 if(process.env.RIGHTS_CAPTURE_DIR){await panel.scrollIntoViewIfNeeded();await panel.screenshot({path:process.env.RIGHTS_CAPTURE_DIR+"/privacy-rights-"+width+".png"});}
 await confirm.check();await submit.click();await panel.getByText("Access information · Received",{exact:true}).waitFor();assert.equal(rightsWrites.length,1);
 await confirm.check();await submit.click();await panel.getByText("You already have an open matching request.").waitFor();assert.equal(cases.length,1);
 await panel.getByRole("button",{name:"Withdraw request"}).click();const withdraw=panel.getByRole("button",{name:"Confirm withdrawal"});assert.equal(await withdraw.isEnabled(),false);await panel.getByRole("checkbox",{name:"Withdraw this request only."}).check();await withdraw.click();await panel.getByText("Access information · Withdrawn",{exact:true}).waitFor();assert.equal(rightsWrites.length,3);
 assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
 user.id="sample-worker";user.role="worker";cases=[];await page.goto(new URL("/app",base).href);await page.getByRole("button",{name:"Account menu"}).click();await page.getByRole("menuitem",{name:"My profile"}).click();await panel.getByRole("button",{name:/Privacy rights requests/}).click();await panel.getByText("No privacy rights requests yet.").waitFor();assert.equal(await who.count(),0);assert.equal(rightsWrites.length,3);assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
 console.log(width+"px: actual profile rights form, minimal intake, owner-only guidance, explicit submit/idempotency/withdrawal, isolated staff and no overflow");
 }finally{await page.close();}
 }
}finally{await browser.close();}})().catch(e=>{console.error(e);process.exitCode=1;});
