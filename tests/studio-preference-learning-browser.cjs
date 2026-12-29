const assert=require("node:assert/strict"),{chromium}=require("playwright"),{createHash,randomUUID}=require("node:crypto");
const base=new URL(process.env.STUDIO_TEST_URL||"http://127.0.0.1:3291");assert.equal(base.hostname,"127.0.0.1");
(async()=>{const browser=await chromium.launch({headless:true,executablePath:process.env.STUDIO_TEST_CHROMIUM,args:["--no-sandbox"]});try{
 for(const [width,height] of [[320,700],[390,820],[768,900],[1440,950]]){
  const page=await browser.newPage({viewport:{width,height},deviceScaleFactor:1,isMobile:width<768,hasTouch:width<768,reducedMotion:"reduce",serviceWorkers:"block"});
  try{
   const user={id:"synthetic-one",role:"madam",fullName:"Example Owner",email:"owner@example.invalid",shopId:"synthetic-shop",shop:{id:"synthetic-shop",name:"Example Atelier",currency:"GHS",plan:"enterprise"}};
   let identity=user,available=true,wrongScope=false,denySave=false,mutations=[],memory=new Map();
   const scopeFor=(u=identity)=>createHash("sha256").update(`${u.id}:${u.shopId}`).digest("hex");
   const keys=["dashboard","orders","payments","customers","board","fittings","tasks","team","settings","costing","quote","style-assist","messages","projection","assets","contacts","asset-register","accra-runs","community","curriculum","webinars","progress","portfolio","certificate"],enabled=Object.fromEntries(keys.map(k=>[k,true])),access=Object.fromEntries(keys.map(k=>[k,{view:true,edit:true}]));
   const customer={id:"fixture-customer",name:"Example customer",phone:"",email:""},settings={currency:"GHS",studioName:"Example Atelier"};
   const fixtures={"/api/menu-settings":enabled,"/api/dashboard":{orders:[],payments:[],fittings:[],tasks:[],users:[],customers:[customer],settings,styleConcepts:[]},"/api/settings":settings,"/api/platform-settings":{},"/api/orders":[],"/api/customers":[customer],"/api/plan":{plan:"enterprise"},"/api/tasks":[],"/api/users":[],"/api/studio-assistant/speech":{enabled:false,available:false}};
   await page.addInitScript(()=>{window.SpeechRecognition=undefined;if(window.speechSynthesis){window.speechSynthesis.getVoices=()=>[];window.speechSynthesis.speak=()=>{throw Error("Unexpected speech")};window.speechSynthesis.cancel=()=>{};}});
   await page.route("**/*",async route=>{
    const req=route.request(),url=new URL(req.url());if(url.origin!==base.origin)return route.abort();
    if(req.method()==="POST"&&url.pathname==="/api/auth/studio-activity")return route.fulfill({json:{ok:true}});
    if(url.pathname==="/api/auth/me")return route.fulfill({json:{user:identity}});
    if(url.pathname==="/api/role-access")return route.fulfill({json:{role:identity.role,access}});
    if(url.pathname==="/api/auth/assistant-preferences"){
      const scope=scopeFor(),old=memory.get(scope)??null;
      if(req.method()==="GET")return route.fulfill({json:{scope:wrongScope?"a".repeat(64):scope,available,memory:old}});
      const body=req.postDataJSON();mutations.push({method:req.method(),scope,body});
      assert.equal(body.scope,scope,"client must never send another scope");
      if(denySave)return route.fulfill({status:403,json:{error:"No longer authorized"}});
      if((old?.revision??null)!==body.expectedRevision)return route.fulfill({status:409,json:{error:"Preferences changed"}});
      if(req.method()==="PUT"){
       assert.equal(body.consent,true);assert.equal(available,true);
       assert.deepEqual(Object.keys(body).sort(),["consent","expectedRevision","preferences","scope"]);
       assert.deepEqual(Object.keys(body.preferences).sort(),["designStyle","garmentAudience","language","tone","workHabit"]);
       assert.doesNotMatch(JSON.stringify(body),/keep replies|use detailed|Alice|Example customer|measurements|message|transcript/i);
       memory.set(scope,{revision:randomUUID(),preferences:body.preferences});
      }else if(req.method()==="DELETE")memory.delete(scope);else throw Error("unexpected method");
      return route.fulfill({json:{scope,available,memory:memory.get(scope)??null}});
    }
    if(url.pathname==="/api/studio-assistant/summary"){
      assert.match(url.search,/^\?topic=orders&period=overdue$/);return route.fulfill({json:{count:3,asOf:new Date().toISOString(),scope:{userId:identity.id,shopId:identity.shopId,role:identity.role}}});
    }
    if(!["GET","HEAD"].includes(req.method()))throw Error("unexpected write "+req.method()+" "+url.pathname);
    if(!url.pathname.startsWith("/api/"))return route.continue();
    return route.fulfill({json:fixtures[url.pathname]??[]});
   });
   const launcher=page.locator("[data-studio-assistant-launcher]"),nav=page.getByRole("dialog",{name:"Ask Sewsiness"}),log=nav.getByRole("log",{name:"Conversation"}),proposal=nav.getByRole("region",{name:"Review suggested preference"});
   const open=async()=>{await page.goto(new URL("/app",base).href);await launcher.waitFor();await launcher.click();await nav.waitFor();};
   const send=async(t)=>{await nav.getByRole("textbox",{name:"Review your command"}).fill(t);await nav.getByRole("button",{name:"Review action"}).click();};
   const show=async(text)=>{await send(text);await proposal.waitFor();};
   const save=async()=>{const button=proposal.getByRole("button",{name:"Save preference",exact:true});assert.equal(await button.isEnabled(),false);await proposal.getByRole("checkbox",{name:/I choose to remember/}).check();await button.click();await log.getByText(/Preference saved for your account/).last().waitFor();await proposal.waitFor({state:"hidden"});};
   await open();
   await send("How many orders are overdue?");await log.getByText("You have 3 overdue orders (Ghana time). Say “show them” to open the relevant list.",{exact:true}).waitFor();
   await show("Keep replies brief");assert.equal(mutations.length,0);assert.equal(await proposal.getByRole("combobox").inputValue(),"concise");
   const toggle=proposal.getByRole("checkbox",{name:/I choose to remember/});await toggle.check();await proposal.getByRole("combobox").selectOption("detailed");assert.equal(await toggle.isChecked(),false);assert.equal(mutations.length,0);
   if(process.env.STYLE_CAPTURE_DIR)await page.screenshot({path:process.env.STYLE_CAPTURE_DIR+"/suggestion-"+width+".png"});
   await save();assert.equal(mutations.length,1);assert.equal(memory.get(scopeFor()).preferences.tone,"detailed");
   await send("How many orders are overdue?");await log.getByText(/3 overdue orders .*Review the records there before making changes/).waitFor();
   await show("Keep replies brief");await proposal.getByRole("button",{name:"Not now"}).click();assert.equal(mutations.length,1);await proposal.waitFor({state:"hidden"});
   await show("Keep replies brief");await save();assert.equal(memory.get(scopeFor()).preferences.tone,"concise");
   await send("How many orders are overdue?");await log.getByText("You have 3 overdue orders (Ghana time).",{exact:true}).waitFor();
   // Stale revision cannot overwrite another explicit preference edit.
   await show("I prefer menswear");const old=memory.get(scopeFor());memory.set(scopeFor(),{revision:randomUUID(),preferences:{...old.preferences,workHabit:"quick-options"}});await proposal.getByRole("checkbox",{name:/I choose to remember/}).check();await proposal.getByRole("button",{name:"Save preference",exact:true}).click();await proposal.getByRole("alert").waitFor();assert.equal(await proposal.getByRole("button",{name:"Save preference",exact:true}).isEnabled(),false);assert.equal(memory.get(scopeFor()).preferences.garmentAudience,"unspecified");await proposal.getByRole("button",{name:"Not now"}).click();
   denySave=true;await show("I prefer menswear");await proposal.getByRole("checkbox",{name:/I choose to remember/}).check();await proposal.getByRole("button",{name:"Save preference",exact:true}).click();await proposal.getByRole("alert").getByText(/No longer authorized/).waitFor();await proposal.getByRole("button",{name:"Not now"}).click();denySave=false;
   const originalScope=scopeFor(),originalWrites=mutations.length;
   for(const other of [{...user,id:"other-user"},{...user,shopId:"other-shop",shop:{...user.shop,id:"other-shop"}}]){
    identity=other;await open();await send("How many orders are overdue?");await log.getByText("You have 3 overdue orders (Ghana time). Say “show them” to open the relevant list.",{exact:true}).waitFor();await show("I prefer womenswear");await proposal.getByRole("button",{name:"Not now"}).click();assert.equal(memory.get(scopeFor()),undefined);assert.equal(mutations.length,originalWrites);
   }
   identity=user;await open();assert.ok(memory.has(originalScope));
   wrongScope=true;await send("Keep replies brief");await log.getByText(/Preference remembering is unavailable/).waitFor();assert.equal(await proposal.count(),0);wrongScope=false;
   // Existing opt-out delete works without changing business access; next response is unpersonalized.
   available=false;await nav.getByRole("button",{name:"Assistant settings"}).click();await nav.getByRole("button",{name:/Personalize your assistant/}).click();await nav.getByRole("button",{name:"Turn off and delete my preferences"}).click();await page.waitForFunction(()=>!document.querySelector("[aria-label='Private assistant preferences']"));assert.equal(memory.has(originalScope),false);await nav.getByRole("button",{name:"Back to chat"}).click();
   await send("Keep replies brief");await log.getByText(/Preference remembering is unavailable/).last().waitFor();assert.equal(await proposal.count(),0);
   await send("How many orders are overdue?");await log.getByText("You have 3 overdue orders (Ghana time). Say “show them” to open the relevant list.",{exact:true}).waitFor();
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
   console.log(width+"px: explicit suggestion, editable consent, no accidental save, revision and authorization failure, account/studio isolation, opt-out/delete and fresh default response verified");
  }finally{await page.close();}
 }
}finally{await browser.close();}})().catch(e=>{console.error(e);process.exitCode=1;});
