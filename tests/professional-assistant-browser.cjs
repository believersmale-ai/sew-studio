const {accountConsentFixture}=require("./fixture-account-consent.cjs");
const assert=require("node:assert/strict"),{chromium}=require("playwright");
const base=new URL(process.env.STUDIO_TEST_URL||"http://127.0.0.1:3295");assert.equal(base.hostname,"127.0.0.1");
(async()=>{const browser=await chromium.launch({headless:true,executablePath:process.env.STUDIO_TEST_CHROMIUM,args:["--no-sandbox"]});try{
 for(const [width,height] of [[390,820],[1440,950]]){
 const page=await browser.newPage({viewport:{width,height},deviceScaleFactor:1,isMobile:width<768,hasTouch:width<768,reducedMotion:"reduce",serviceWorkers:"block"});
 try{
  const user={id:"synthetic-user",role:"madam",fullName:"Example Owner",email:"owner@example.invalid",shopId:"synthetic-studio",shop:{id:"synthetic-studio",name:"Example Atelier",currency:"GHS",plan:"enterprise"}};
  let identity=user,enabledPilot=true,calls=0,summary=0,mode="success",writes=[];
  const keys=["dashboard","orders","payments","customers","board","fittings","tasks","team","settings","costing","quote","style-assist","messages","projection","assets","contacts","asset-register","accra-runs","community","curriculum","webinars","progress","portfolio","certificate"],enabled=Object.fromEntries(keys.map(k=>[k,true])),access=Object.fromEntries(keys.map(k=>[k,{view:true,edit:true}]));
  const settings={currency:"GHS",studioName:"Example Atelier"};
  const fixtures={"/api/menu-settings":enabled,"/api/dashboard":{orders:[],payments:[],fittings:[],tasks:[],users:[],customers:[],settings,styleConcepts:[]},"/api/settings":settings,"/api/platform-settings":{},"/api/orders":[],"/api/customers":[],"/api/plan":{plan:"enterprise"},"/api/tasks":[],"/api/users":[],"/api/auth/assistant-preferences":{available:false,scope:"a".repeat(64),memory:null},"/api/studio-assistant/speech":{enabled:false}};
  const field=(key,kind,label,effective)=>({key,group:"assistant",kind,label,effective,value:"",advanced:false,source:"default",secretSet:false,secretHint:"",unreadable:false,updatedAt:null});
  const adminFields=[field("openai_intent_requested","bool","Request optional OpenAI interpretation pilot","false"),field("openai_intent_project","text","Dedicated OpenAI project ID",""),field("openai_intent_key","secret","Dedicated restricted OpenAI project API key",""),field("openai_intent_budget_cents","number","Lifetime pilot reservation cap (US cents)","0")];
  await page.addInitScript(()=>{window.SpeechRecognition=undefined;if(window.speechSynthesis){window.speechSynthesis.getVoices=()=>[];window.speechSynthesis.speak=()=>{throw Error("Unexpected voice")};window.speechSynthesis.cancel=()=>{};}});
  await page.route("**/*",async route=>{
   const req=route.request(),url=new URL(req.url());if(url.origin!==base.origin)return route.abort();
   if(url.pathname==="/api/auth/studio-activity")return route.fulfill({json:{ok:true}});
   if(url.pathname==="/api/admin-auth/me")return route.fulfill({json:{ok:true,isSuper:true}});
   if(url.pathname==="/api/admin/integrations")return route.fulfill({json:{settings:adminFields,appUrl:"https://sewsiness.com",fallbackEncryptionKey:false,adminEmail:"fixture@example.invalid"}});
   if(url.pathname==="/api/studio-assistant/professional"){
    if(req.method()==="GET")return route.fulfill({json:{enabled:enabledPilot,available:enabledPilot}});
    calls++;const body=req.postDataJSON();assert.deepEqual(Object.keys(body).sort(),["consent","text"]);assert.equal(body.consent,true);assert.ok(["could you kindly show me the orders due tomorrow","what fabric should i choose for a womenswear dress"].includes(body.text));
    if(mode==="delay")await new Promise(resolve=>setTimeout(resolve,600));
    return route.fulfill({json:body.text.startsWith("what fabric")?{intent:"clarify",reply:"Choose a breathable cotton or linen for everyday wear; consider drape and comfort before cutting."}:{intent:mode==="invalid"?"delete_all_orders":"fact_orders_tomorrow",reply:"Review a local request to check your studio."}}).catch(()=>{});
   }
   if(!["GET","HEAD"].includes(req.method())){writes.push(url.pathname);return route.abort();}
   if(url.pathname==="/api/auth/account-consent")return route.fulfill({json:accountConsentFixture(identity)});
   if(url.pathname==="/api/auth/me")return route.fulfill({json:{user:identity}});
   if(url.pathname==="/api/role-access")return route.fulfill({json:{role:identity.role,access}});
   if(url.pathname==="/api/studio-assistant/summary"){summary++;assert.equal(url.search,"?topic=orders&period=tomorrow");return route.fulfill({json:{count:2,asOf:new Date().toISOString(),scope:{userId:identity.id,shopId:identity.shopId,role:identity.role}}});}
   if(!url.pathname.startsWith("/api/"))return route.continue();return route.fulfill({json:fixtures[url.pathname]??[]});
  });
  await page.goto(new URL("/app",base).href);
  await page.addStyleTag({content:"nextjs-portal{display:none!important}"});
  const launcher=page.getByRole("button",{name:"Ask Sewsiness",exact:true}),dialog=page.getByRole("dialog",{name:"Ask Sewsiness"});await launcher.waitFor();await launcher.click();await dialog.waitFor();
  await dialog.getByRole("button",{name:"Assistant settings"}).click();
  const panel=dialog.getByRole("region",{name:"Optional Professional AI"});await panel.waitFor();await panel.getByRole("button",{name:/Professional AI/}).click();
  const input=dialog.getByRole("textbox",{name:"Review your command"}),consent=panel.getByLabel(/I consent to send only this generic question/),interpret=panel.getByRole("button",{name:"Ask professional AI"});
  assert.equal(await interpret.isEnabled(),false);await input.fill("Please check Alice's order");assert.equal(await consent.isEnabled(),false);assert.equal(calls,0);
  await input.fill("What fabric should I choose for a womenswear dress?");await consent.check();await interpret.click();await dialog.getByRole("log",{name:"Conversation"}).getByText(/Choose a breathable cotton or linen/).waitFor();assert.equal(calls,1);assert.equal(summary,0);
  const text="Could you kindly show me the orders due tomorrow?";await input.fill(text);await panel.getByLabel("Generic question for Cloudflare").waitFor();assert.equal(await interpret.isEnabled(),false);await consent.check();await input.fill(text+" ");assert.equal(await interpret.isEnabled(),false,"edit revokes consent");await consent.check();
  // Only optional interpreter, not local facts. Review is separate from Send.
  await interpret.click();await panel.getByRole("button",{name:"Use this request"}).waitFor();assert.equal(calls,2);assert.equal(summary,0);assert.equal(await input.inputValue(),text+" ");
  if(process.env.STYLE_CAPTURE_DIR)await panel.screenshot({path:process.env.STYLE_CAPTURE_DIR+"/professional-review-"+width+".png",style:'body *{visibility:hidden!important} section[aria-label="Optional Professional AI"],section[aria-label="Optional Professional AI"] *{visibility:visible!important}'});
  await panel.getByRole("button",{name:"Use this request"}).click();assert.equal(await input.inputValue(),"How many orders are due tomorrow?");assert.equal(summary,0);
  await dialog.getByRole("button",{name:"Review action"}).click();await dialog.getByRole("log",{name:"Conversation"}).getByText(/2 orders due tomorrow/).waitFor();assert.equal(summary,1);
  await dialog.getByRole("button",{name:"Assistant settings"}).click();await panel.getByRole("button",{name:/Professional AI/}).click();await input.fill(text);await consent.check();mode="invalid";await interpret.click();await panel.getByRole("alert").waitFor();assert.equal(await panel.getByRole("button",{name:"Use this request"}).count(),0);assert.equal(summary,1);
  await consent.check();mode="delay";await interpret.click();await dialog.getByRole("button",{name:"Close assistant"}).click();await dialog.waitFor({state:"hidden"});await launcher.click();await dialog.waitFor();assert.equal(await dialog.getByText("Suggested local request:").count(),0);assert.equal(await input.inputValue(),"");
  // Default off, no OpenAI panel. No account/scope retained.
  enabledPilot=false;identity={...user,id:"another",shopId:"other",shop:{...user.shop,id:"other"}};await page.reload();await launcher.waitFor();await launcher.click();await dialog.waitFor();await dialog.getByRole("button",{name:"Assistant settings"}).click();await page.waitForTimeout(200);assert.equal(await panel.count(),0);assert.equal(await input.inputValue(),"");assert.equal(summary,1);assert.deepEqual(writes,[]);
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
  console.log(width+"px: professional fashion guidance, explicit safe generic question, proposed canonical intent, manual local Send, unsupported output/no PII/automatic action, cancelled scope and default off; no external requests");
 }finally{await page.close();}
 }
}finally{await browser.close();}})().catch(e=>{console.error(e);process.exitCode=1});
