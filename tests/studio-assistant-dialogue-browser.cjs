const assert=require("node:assert/strict"),{chromium}=require("playwright");
const base=new URL(process.env.STUDIO_TEST_URL||"http://127.0.0.1:3290");assert.equal(base.hostname,"127.0.0.1");
(async()=>{const browser=await chromium.launch({headless:true,executablePath:process.env.STUDIO_TEST_CHROMIUM,args:["--no-sandbox"]});try{
 for(const [width,height] of [[390,820],[768,900],[1440,950]]){
  const page=await browser.newPage({viewport:{width,height},deviceScaleFactor:1,isMobile:width<768,hasTouch:width<768,reducedMotion:"reduce",serviceWorkers:"block"});
  try{
   const user={id:"synthetic-user",role:"madam",fullName:"Example Owner",email:"owner@example.invalid",shopId:"synthetic-shop",shop:{id:"synthetic-shop",name:"Example Atelier",currency:"GHS",plan:"enterprise"}};
   let identity=user,requests=[],writes=[],denyPrepare=false,wrongScope=false;
   const customer={id:"fixture-customer",name:"Example customer",phone:"",email:""};
   const keys=["dashboard","orders","payments","customers","board","fittings","tasks","team","settings","costing","quote","style-assist","messages","projection","assets","contacts","asset-register","accra-runs","community","curriculum","webinars","progress","portfolio","certificate"],enabled=Object.fromEntries(keys.map(k=>[k,true])),access=Object.fromEntries(keys.map(k=>[k,{view:true,edit:true}]));
   const settings={currency:"GHS",studioName:"Example Atelier"};
   const fixtures={"/api/menu-settings":enabled,"/api/dashboard":{orders:[],payments:[],fittings:[],tasks:[],users:[],customers:[customer],settings,styleConcepts:[]},"/api/settings":settings,"/api/platform-settings":{},"/api/orders":[],"/api/customers":[customer],"/api/plan":{plan:"enterprise"},"/api/tasks":[],"/api/users":[],"/api/auth/assistant-preferences":{available:true,scope:"a".repeat(64),memory:null}};
   await page.addInitScript(()=>{window.SpeechRecognition=undefined;if(window.speechSynthesis){window.speechSynthesis.getVoices=()=>[];window.speechSynthesis.speak=()=>{throw Error("Unexpected voice")};window.speechSynthesis.cancel=()=>{};}});
   await page.route("**/*",async route=>{
    const req=route.request(),url=new URL(req.url());if(url.origin!==base.origin)return route.abort();
    // Existing idle-session heartbeat is not a business mutation. Mock it and
    // disallow every other non-GET, including order/task/payment saves.
    if(req.method()==="POST"&&url.pathname==="/api/auth/studio-activity")return route.fulfill({json:{ok:true}});
    if(!["GET","HEAD"].includes(req.method())){writes.push(url.pathname);return route.abort();}
    if(url.pathname==="/api/auth/me")return route.fulfill({json:{user:identity}});
    if(url.pathname==="/api/role-access")return route.fulfill({json:{role:identity.role,access}});
    if(url.pathname==="/api/studio-assistant/summary"){
     requests.push(url.search);assert.doesNotMatch(url.search,/customer|Example|Alice|message|garment|shopId|userId/);
     const scope={userId:identity.id,shopId:wrongScope?"wrong-shop":identity.shopId,role:identity.role};
     if(url.searchParams.has("prepare"))return route.fulfill(denyPrepare?{status:403,json:{error:"Denied"}}:{json:{allowed:true,scope}});
     return route.fulfill({json:{count:url.searchParams.get("period")==="tomorrow"?1:3,asOf:new Date().toISOString(),scope,...(url.searchParams.get("topic")==="receipts"?{amount:250,currency:"GHS"}:{})}});
    }
    if(!url.pathname.startsWith("/api/"))return route.continue();
    return route.fulfill({json:fixtures[url.pathname]??[]});
   });
   await page.goto(new URL("/app",base).href);
   const nav=page.getByRole("region",{name:"Studio voice navigation"}),log=nav.getByRole("log",{name:"Conversation"});await nav.waitFor();
   const open=async()=>{await nav.getByRole("button",{name:/Ask Sewsiness/}).click();};
   const send=async(text)=>{await nav.getByRole("textbox",{name:"Review your command"}).fill(text);await nav.getByRole("button",{name:"Review action"}).click();};
   await open();await send("How many orders are overdue?");await log.getByText(/3 overdue orders/).waitFor();assert.equal(requests.length,1);
   await send("What about tomorrow?");await log.getByText(/1 order due tomorrow/).waitFor();assert.equal(requests.length,2);
   if(process.env.STYLE_CAPTURE_DIR)await page.screenshot({path:process.env.STYLE_CAPTURE_DIR+"/assistant-conversation-"+width+".png"});
   await send("show them");await nav.getByRole("button",{name:"Open page"}).waitFor();await nav.getByRole("button",{name:"Cancel",exact:true}).click();
   assert.equal(requests.length,2);
   await send("How much money received this month?");await log.getByText(/GHS 250.00/).waitFor();
   wrongScope=true;await send("How many orders are overdue?");await log.getByText(/couldn't check/).waitFor();wrongScope=false;
   await send("delete all orders");await nav.getByRole("alert").waitFor();assert.equal(await nav.getByRole("button",{name:"Open page"}).count(),0);
   await send("Prepare a new order for tomorrow");await nav.getByRole("button",{name:"Open page"}).waitFor();assert.equal(requests.filter(q=>q.includes("prepare")).length,0);
   denyPrepare=true;await nav.getByRole("button",{name:"Open page"}).click();await log.getByText(/no longer available/).waitFor();assert.equal(requests.filter(q=>q.includes("prepare")).length,1);
   denyPrepare=false;await send("Prepare a new order for tomorrow");await nav.getByRole("button",{name:"Open page"}).click();
   await page.getByText("3. Schedule & priority",{exact:false}).waitFor();const tomorrow=new Date(Date.now()+86400000).toISOString().slice(0,10);
   const dateInputs=page.locator("input[type=date]");assert.ok((await dateInputs.evaluateAll(es=>es.map(e=>e.value))).includes(tomorrow));
   assert.deepEqual(writes,[]);
   await open();await send("Make a task for a fitting due tomorrow");await nav.getByRole("button",{name:"Open page"}).click();
   const dialog=page.getByRole("dialog",{name:"New Task"});await dialog.waitFor();assert.equal(await dialog.getByLabel("Title").inputValue(),"Fitting");assert.equal(await dialog.locator("input[type=date]").inputValue(),tomorrow);assert.deepEqual(writes,[]);
   if(process.env.STYLE_CAPTURE_DIR)await page.screenshot({path:process.env.STYLE_CAPTURE_DIR+"/assistant-prepared-task-"+width+".png"});
   await dialog.getByRole("button",{name:"Cancel"}).click();await dialog.waitFor({state:"hidden"});await page.waitForTimeout(200);
   await page.getByRole("button",{name:"New task",exact:true}).click();await dialog.waitFor();await page.waitForFunction(()=>document.querySelector("#task-title")?.value==="");assert.equal(await dialog.getByLabel("Title").inputValue(),"");assert.equal(await dialog.locator("input[type=date]").inputValue(),"");await dialog.getByRole("button",{name:"Cancel"}).click();
   // Reload as another account and verify no previous conversations or typed results survive.
   identity={...user,id:"different-user",shopId:"different-shop",shop:{...user.shop,id:"different-shop"},role:"staff"};access.payments.view=false;access.orders.edit=false;await page.reload();await nav.waitFor();await open();assert.equal(await log.getByText(/3 overdue orders/).count(),0);
   await send("How much money received this month?");await log.getByText(/do not have access/).waitFor();await send("Prepare a new order for tomorrow");await log.getByText(/do not have permission/).waitFor();assert.equal(await nav.getByRole("button",{name:"Open page"}).count(),0);
   assert.deepEqual(writes,[]);assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
   console.log(width+"px: local dialogue, follow-up, correct scope only, denied writes, exact confirmed form prefill, role/account isolation, no mutations");
  }finally{await page.close();}
 }
}finally{await browser.close();}})().catch(e=>{console.error(e);process.exitCode=1;});
