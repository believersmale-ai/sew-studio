const assert=require("node:assert/strict"),{chromium}=require("playwright");
const base=new URL(process.env.STUDIO_TEST_URL||"http://127.0.0.1:3290");assert.equal(base.hostname,"127.0.0.1");
(async()=>{const browser=await chromium.launch({headless:true,executablePath:process.env.STUDIO_TEST_CHROMIUM,args:["--no-sandbox"]});try{
 for(const [width,height] of [[320,700],[390,820],[768,900],[1440,950]]){
  const page=await browser.newPage({viewport:{width,height},deviceScaleFactor:1,isMobile:width<768,hasTouch:width<768,reducedMotion:"reduce",serviceWorkers:"block"});
  try{
   const user={id:"synthetic-user",role:"madam",fullName:"Example Owner",email:"owner@example.invalid",shopId:"synthetic-shop",shop:{id:"synthetic-shop",name:"Example Atelier",currency:"GHS",plan:"enterprise"}};
   let identity=user,requests=[],writes=[],denyPrepare=false,wrongScope=false;
   const customer={id:"fixture-customer",name:"Example customer",phone:"",email:""};
   const keys=["dashboard","orders","payments","customers","board","fittings","tasks","team","settings","costing","quote","style-assist","messages","projection","assets","contacts","asset-register","accra-runs","community","curriculum","webinars","progress","portfolio","certificate"],enabled=Object.fromEntries(keys.map(k=>[k,true])),access=Object.fromEntries(keys.map(k=>[k,{view:true,edit:true}]));
   const settings={currency:"GHS",studioName:"Example Atelier"};
   const fixtures={"/api/menu-settings":enabled,"/api/dashboard":{orders:[],payments:[],fittings:[],tasks:[],users:[],customers:[customer],settings,styleConcepts:[]},"/api/settings":settings,"/api/platform-settings":{},"/api/orders":[],"/api/customers":[customer],"/api/plan":{plan:"enterprise"},"/api/tasks":[],"/api/users":[],"/api/auth/assistant-preferences":{available:true,scope:"a".repeat(64),memory:null},"/api/studio-assistant/speech":{enabled:false,available:false}};
   await page.addInitScript(()=>{
     window.__voiceMock={starts:0,aborts:0,stops:0,current:null};
     window.SpeechRecognition=class {
       static async available(){return "available";}
       processLocally=false;
       start(){if(!this.processLocally)throw Error("Local only");window.__voiceMock.starts++;window.__voiceMock.current=this;}
       stop(){window.__voiceMock.stops++;this.onend?.();}
       abort(){window.__voiceMock.aborts++;}
     };
     if(window.speechSynthesis){window.speechSynthesis.getVoices=()=>[];window.speechSynthesis.speak=()=>{throw Error("Unexpected voice")};window.speechSynthesis.cancel=()=>{};}
   });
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
   await page.addStyleTag({content:"nextjs-portal{display:none!important}"});
   await page.getByRole("heading",{name:"Dashboard",exact:true}).waitFor();
   const launcher=page.locator("[data-studio-assistant-launcher]");
   const nav=page.getByRole("dialog",{name:"Ask Sewsiness"}),log=nav.getByRole("log",{name:"Conversation"});
   if(process.env.ASSISTANT_EXPECT_DISABLED==="1"){
     await page.waitForTimeout(500);
     assert.equal(await launcher.count(),0);assert.equal(await nav.count(),0);assert.deepEqual(requests,[]);assert.deepEqual(writes,[]);
     console.log(width+"px: default-off hides assistant");continue;
   }
   await launcher.waitFor({state:"visible"});
   const box=await launcher.boundingBox();assert.ok(box.width>=44&&box.height>=44,"accessible launcher target");
   assert.ok(await page.evaluate(()=>{
     const button=document.querySelector("[data-studio-assistant-launcher]"),b=button.getBoundingClientRect();
     const main=document.querySelector("[data-workspace-main]").getBoundingClientRect(),shelf=document.querySelector("[data-studio-assistant-shelf]").getBoundingClientRect();
     if(main.bottom>shelf.top+1||!button.contains(document.elementFromPoint(b.x+b.width/2,b.y+b.height/2)))return false;
     return Array.from(document.querySelectorAll("main button,main a[href],main input,main textarea,main select,main summary,main [role=button]")).every(el=>{
       if(!el.getClientRects().length||getComputedStyle(el).visibility==="hidden")return true;
       // Scrolled-off content still has a layout rect; intersect the actual
       // clipped workspace viewport before checking visual overlap.
       const r=el.getBoundingClientRect(),left=Math.max(r.left,main.left),right=Math.min(r.right,main.right),top=Math.max(r.top,main.top),bottom=Math.min(r.bottom,main.bottom);
       if(right<=left||bottom<=top)return true;
       return b.right<=left||b.left>=right||b.bottom<=top||b.top>=bottom;
     });
   }),"launcher does not overlap visible studio controls");
   assert.equal(await page.getByRole("region",{name:"Studio voice navigation"}).count(),0,"no duplicate inline strip");
   if(width<768){
     await page.getByRole("button",{name:"Workspace menu",exact:true}).click();
     await launcher.waitFor({state:"hidden",timeout:2000});
     assert.equal(await launcher.isVisible(),false,"launcher does not cover workspace menu");
     await page.getByRole("button",{name:"Close workspace menu"}).click();
     await launcher.waitFor({state:"visible"});
   }
   const home=page.locator(".atelier-home-dashboard");
   const before=await home.boundingBox();
   const open=async()=>{await launcher.click();await nav.waitFor();};
   const send=async(text)=>{await nav.getByRole("textbox",{name:"Review your command"}).fill(text);await nav.getByRole("button",{name:"Review action"}).click();};
   if(process.env.STYLE_CAPTURE_DIR)await page.screenshot({path:process.env.STYLE_CAPTURE_DIR+"/assistant-closed-"+width+".png"});
   await open();
   assert.equal(await nav.getByRole("button",{name:"Close assistant"}).evaluate(e=>document.activeElement===e),true,"focus enters dialog; no automatic mobile keyboard");
   if(process.env.STYLE_CAPTURE_DIR)await page.screenshot({path:process.env.STYLE_CAPTURE_DIR+"/assistant-open-"+width+".png"});
   const after=await home.boundingBox();assert.equal(after.y,before.y,"opening assistant does not shift dashboard");
   // Inspect keyboard-safe geometry using the same visualViewport CSS variables
   // used by the application. This simulates the raised mobile keyboard only.
   if(width<=768){
     await page.evaluate(()=>{const d=document.querySelector("[data-studio-assistant-dialog]");d.style.setProperty("--mobile-visible-height","340px");d.style.setProperty("--mobile-keyboard-inset",(innerHeight-340)+"px");});
     await page.waitForFunction(()=>document.querySelector("[data-studio-assistant-dialog]").getBoundingClientRect().bottom<=341);
     const geometry=await page.evaluate(()=>{const d=document.querySelector("[data-studio-assistant-dialog]").getBoundingClientRect(),f=document.querySelector("[data-studio-assistant-composer]").getBoundingClientRect(),s=document.querySelector("[data-studio-assistant-scroll]");return {dTop:d.top,dBottom:d.bottom,fBottom:f.bottom,scroll:s.scrollHeight> s.clientHeight,visibleBottom:innerHeight-parseFloat(getComputedStyle(document.querySelector("[data-studio-assistant-dialog]")).getPropertyValue("--mobile-keyboard-inset"))};});
     assert.ok(geometry.dTop>=0&&geometry.dBottom<=geometry.visibleBottom+1&&geometry.fBottom<=geometry.visibleBottom+1&&geometry.scroll,"keyboard-safe pinned composer and scrolling body "+JSON.stringify(geometry));
     await page.evaluate(()=>{const d=document.querySelector("[data-studio-assistant-dialog]");d.style.removeProperty("--mobile-visible-height");d.style.removeProperty("--mobile-keyboard-inset");});
   }
   // Voice is explicit opt-in, no automatic send. Close aborts local mock.
   await nav.getByRole("button",{name:"Open voice conversation"}).click();
   assert.equal(await page.evaluate(()=>window.__voiceMock.starts),0,"opening the dedicated view does not capture audio");
   assert.equal(await nav.getByRole("button",{name:/Personalize your assistant/}).count(),0);
   if(process.env.STYLE_CAPTURE_DIR)await page.screenshot({path:process.env.STYLE_CAPTURE_DIR+"/assistant-voice-"+width+".png"});
   await nav.getByRole("button",{name:"Start voice session"}).click();
   assert.equal(await nav.getByRole("region",{name:"Optional cloud microphone"}).count(),0,"cloud fallback remains hidden with its flag off");
   const consent=nav.getByRole("checkbox",{name:/Allow the microphone locally/});
   await consent.waitFor();assert.equal(await consent.isChecked(),false);
   const speak=nav.getByRole("button",{name:/Speak /});
   assert.equal(await speak.isEnabled(),false);await consent.check();await speak.click();
   await page.waitForFunction(()=>window.__voiceMock.starts===1);
   await page.evaluate(()=>window.__voiceMock.current.onresult?.({results:[[{transcript:"How many orders are overdue?"}]]}));
   const input=nav.getByRole("textbox",{name:"Review your command"});
   await page.waitForFunction(()=>document.querySelector("#studio-assistant-command").value==="How many orders are overdue?");
   assert.equal(await input.inputValue(),"How many orders are overdue?");assert.equal(requests.length,0,"transcription not sent automatically");
   await page.keyboard.press("Escape");await nav.waitFor({state:"hidden"});
   assert.equal(await page.evaluate(()=>window.__voiceMock.aborts),1,"closing stops local microphone");
   await launcher.waitFor({state:"visible"});
   await page.waitForFunction(()=>document.activeElement===document.querySelector("[data-studio-assistant-launcher]"),null,{timeout:2000});
   assert.equal(await launcher.evaluate(e=>document.activeElement===e),true,"focus restored to launcher");
   await open();
   assert.equal(await nav.getByRole("textbox",{name:"Review your command"}).inputValue(),"");
   await nav.getByRole("button",{name:"Open voice conversation"}).click();
   await nav.getByRole("button",{name:"Start voice session"}).click();
   await consent.check();await speak.click();await page.waitForFunction(()=>window.__voiceMock.starts===2);
   await nav.getByRole("button",{name:"Back to chat"}).click();
   assert.equal(await page.evaluate(()=>window.__voiceMock.aborts),2,"back releases microphone");
   assert.equal(await nav.getByRole("region",{name:"In-app voice session"}).count(),0);
   assert.ok(await nav.getByRole("button",{name:"Open voice conversation"}).isVisible());
   assert.equal(await nav.getByRole("button",{name:"Start voice session"}).count(),0);
   await nav.getByRole("button",{name:"Assistant settings"}).click();
   const memory=nav.getByRole("button",{name:/Personalize your assistant/});await memory.waitFor();await memory.click();
   await nav.getByRole("checkbox",{name:/I choose to remember/}).waitFor();assert.equal(await nav.getByRole("checkbox",{name:/I choose to remember/}).isChecked(),false);assert.equal(await nav.getByRole("button",{name:"Save preferences"}).isEnabled(),false);await memory.click();await nav.getByRole("button",{name:"Back to chat"}).click();
   await send("How many orders are overdue?");await log.getByText(/3 overdue orders/).waitFor();assert.equal(requests.length,1);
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
   const dialog=page.getByRole("dialog",{name:"New Task"});await dialog.waitFor();await launcher.waitFor({state:"hidden",timeout:2000});assert.equal(await launcher.isVisible(),false,"launcher hidden while another form dialog is active");
   await page.waitForFunction(()=>{const d=document.querySelector('[role="dialog"][data-state="open"]:not([data-studio-assistant-dialog])');return d?.contains(document.activeElement);},null,{timeout:2000});
   assert.ok(await dialog.evaluate(el=>el.contains(document.activeElement)),"assistant close must not steal the new form's focus");assert.equal(await dialog.getByLabel("Title").inputValue(),"Fitting");assert.equal(await dialog.locator("input[type=date]").inputValue(),tomorrow);assert.deepEqual(writes,[]);
   if(process.env.STYLE_CAPTURE_DIR)await page.screenshot({path:process.env.STYLE_CAPTURE_DIR+"/assistant-prepared-task-"+width+".png"});
   await dialog.getByRole("button",{name:"Cancel"}).click();await dialog.waitFor({state:"hidden"});await page.waitForTimeout(200);
   await page.getByRole("button",{name:"New task",exact:true}).click();await dialog.waitFor();await page.waitForFunction(()=>document.querySelector("#task-title")?.value==="");assert.equal(await dialog.getByLabel("Title").inputValue(),"");assert.equal(await dialog.locator("input[type=date]").inputValue(),"");await dialog.getByRole("button",{name:"Cancel"}).click();
   // Reload as another account and verify no previous conversations or typed results survive.
   identity={...user,id:"different-user",shopId:"different-shop",shop:{...user.shop,id:"different-shop"},role:"staff"};access.payments.view=false;access.orders.edit=false;await page.reload();await launcher.waitFor({state:"visible"});await open();assert.equal(await log.getByText(/3 overdue orders/).count(),0);
   await send("How much money received this month?");await log.getByText(/do not have access/).waitFor();await send("Prepare a new order for tomorrow");await log.getByText(/do not have permission/).waitFor();assert.equal(await nav.getByRole("button",{name:"Open page"}).count(),0);
   assert.deepEqual(writes,[]);assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
   console.log(width+"px: floating launcher/no overlap, modal focus/voice lifecycle, keyboard-safe composer, opt-in memory, dialogue/follow-up, scope isolation, correct unsaved form prefill, no mutations");
  }finally{await page.close();}
 }
}finally{await browser.close();}})().catch(e=>{console.error(e);process.exitCode=1;});
