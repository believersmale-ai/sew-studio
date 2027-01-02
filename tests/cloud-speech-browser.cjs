const { dismissSeasonalGreeting } = require("./fixture-dismiss-new-year.cjs");
const {accountConsentFixture}=require("./fixture-account-consent.cjs");
const assert=require("node:assert/strict"),{chromium}=require("playwright");
const base=new URL(process.env.STUDIO_TEST_URL||"http://127.0.0.1:3293");assert.equal(base.hostname,"127.0.0.1");
(async()=>{const browser=await chromium.launch({headless:true,executablePath:process.env.STUDIO_TEST_CHROMIUM,args:["--no-sandbox","--use-fake-device-for-media-stream","--use-fake-ui-for-media-stream"]});try{
 for(const [width,height] of [[390,820],[1440,950]]){
  const context=await browser.newContext({viewport:{width,height},deviceScaleFactor:1,isMobile:width<768,hasTouch:width<768,reducedMotion:"reduce",serviceWorkers:"block",permissions:["microphone"]});
  const page=await context.newPage();await dismissSeasonalGreeting(page);
  try{
   const user={id:"fixture-owner",role:"madam",fullName:"Example Owner",email:"owner@example.invalid",shopId:"fixture-studio",shop:{id:"fixture-studio",name:"Example Atelier",currency:"GHS",plan:"enterprise"}};
   const customer={id:"fixture-customer",name:"Example customer",phone:"",email:""};
   const keys=["dashboard","orders","payments","customers","board","fittings","tasks","team","settings","costing","quote","style-assist","messages","projection","assets","contacts","asset-register","accra-runs","community","curriculum","webinars","progress","portfolio","certificate"],enabled=Object.fromEntries(keys.map(k=>[k,true])),access=Object.fromEntries(keys.map(k=>[k,{view:true,edit:true}]));
   let clips=0,summary=0,stylist=0,cap=true;
   const settings={currency:"GHS",studioName:"Example Atelier"};
   const fixtures={"/api/auth/account-consent":accountConsentFixture(user),"/api/auth/me":{user},"/api/menu-settings":enabled,"/api/role-access":{role:"madam",access},"/api/dashboard":{orders:[],payments:[],fittings:[],tasks:[],users:[],customers:[customer],settings,styleConcepts:[]},"/api/settings":settings,"/api/platform-settings":{},"/api/orders":[],"/api/customers":[customer],"/api/customers/fixture-customer":{customer,orders:[],measurements:[],feedback:[],styleConcepts:[]},"/api/style-assist/status":{conversationEnabled:true,plan:"trial",textProvider:"cloudflare",imageProvider:"cloudflare",period:"entire trial",imagePeriod:"trial month 1 of 3",textReady:true,imageReady:true,textRemaining:9,imageRemaining:3},"/api/plan":{plan:"enterprise"},"/api/auth/assistant-preferences":{available:false,memory:null,scope:"a".repeat(64)}};
   await page.addInitScript(()=>{
    window.SpeechRecognition=undefined;window.__streams=[];window.__micRequests=0;window.__deny=false;
    const get=navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
    navigator.mediaDevices.getUserMedia=async input=>{window.__micRequests++;if(window.__deny)throw new DOMException("Denied","NotAllowedError");const s=await get(input);window.__streams.push(s);return s;};
    if(window.speechSynthesis){window.speechSynthesis.getVoices=()=>[];window.speechSynthesis.speak=()=>{throw Error("Unexpected audio")};window.speechSynthesis.cancel=()=>{};}
   });
   await page.route("**/*",async route=>{
    const req=route.request(),url=new URL(req.url());if(url.origin!==base.origin)return route.abort();
    if(url.pathname==="/api/auth/studio-activity")return route.fulfill({json:{ok:true}});
    if(url.pathname==="/api/studio-assistant/speech"){
     if(req.method()==="GET")return route.fulfill({json:{enabled:true,available:cap}});
     assert.equal(req.method(),"POST");clips++;const b=req.postDataBuffer();assert.ok(b.length>=8044&&b.length<=384044);assert.equal(b.subarray(0,4).toString(),"RIFF");assert.equal(b.readUInt32LE(4),b.length-8);assert.equal(b.readUInt16LE(20),1);assert.equal(b.readUInt16LE(22),1);assert.equal(b.readUInt32LE(24),16000);assert.equal(b.readUInt16LE(34),16);assert.equal(b.readUInt32LE(40),b.length-44);assert.equal(req.headers()["content-type"],"audio/wav");assert.equal(req.headers()["x-sewsiness-audio-consent"],"yes");assert.equal(url.search,"");
     return route.fulfill({json:{text:clips===1?"How many orders are overdue?":"Suggest a modest neckline."}});
    }
    if(url.pathname==="/api/studio-assistant/summary"){summary++;return route.fulfill({json:{count:2,asOf:new Date().toISOString(),scope:{userId:user.id,shopId:user.shopId,role:user.role}}});}
    if(url.pathname==="/api/style-assist/conversation"){if(req.method()==="POST"){stylist++;return route.fulfill({json:{reply:"A round neckline."}});}return route.fulfill({json:{enabled:true,textRemaining:9}});}
    if(!["GET","HEAD"].includes(req.method()))return route.abort();
    if(!url.pathname.startsWith("/api/"))return route.continue();
    return route.fulfill({json:fixtures[url.pathname]??[]});
   });
   await page.goto(new URL("/app",base).href);
   const launcher=page.getByRole("button",{name:"Ask Sewsiness",exact:true});const nav=page.getByRole("dialog",{name:"Ask Sewsiness"});const open=async()=>{await launcher.waitFor();await launcher.click();await nav.waitFor();};await open();await nav.getByRole("button",{name:"Open voice conversation"}).click();await nav.getByRole("button",{name:"Start voice session"}).click();
   const cloud=nav.getByRole("region",{name:"Optional cloud microphone"});await cloud.waitFor();
   const consent=cloud.getByLabel(/I consent to send this short/),record=cloud.getByRole("button",{name:"Record voice"}),stop=cloud.getByRole("button",{name:"Stop recording"}),transcribe=cloud.getByRole("button",{name:"Transcribe clip"});
   assert.equal(await record.isEnabled(),false);assert.equal(await page.evaluate(()=>window.__micRequests),0);
   await consent.check();assert.equal(await record.isEnabled(),true);
   if(process.env.STYLE_CAPTURE_DIR)await cloud.screenshot({path:process.env.STYLE_CAPTURE_DIR+"/mobile-cloud-microphone-"+width+".png",style:'body *{visibility:hidden!important} section[aria-label="Optional cloud microphone"],section[aria-label="Optional cloud microphone"] *{visibility:visible!important}'});
   await record.click();await stop.waitFor();await page.waitForTimeout(750);await stop.click();await transcribe.waitFor();assert.equal(clips,0);assert.equal(await page.evaluate(()=>window.__streams.every(s=>s.getTracks().every(t=>t.readyState==="ended"))),true);
   await cloud.getByText("Microphone off. Audio has not been sent.").waitFor();await transcribe.click();await page.waitForFunction(()=>document.querySelector("#studio-assistant-command")?.value==="How many orders are overdue?");assert.equal(clips,1);assert.equal(summary,0);
   await nav.getByRole("textbox",{name:"Review your command"}).fill("How many orders are overdue today?");assert.equal(summary,0);
   await consent.check();await record.click();await stop.waitFor();await page.evaluate(()=>window.dispatchEvent(new Event("blur")));await record.waitFor();assert.equal(await record.isEnabled(),false);assert.equal(await page.evaluate(()=>window.__streams.every(s=>s.getTracks().every(t=>t.readyState==="ended"))),true);assert.equal(clips,1);
   // Permission denial is a graceful typed fallback, no cloud request.
   await page.evaluate(()=>window.__deny=true);await consent.check();await record.click();await cloud.getByText(/Could not access or capture/).waitFor();assert.equal(clips,1);await page.evaluate(()=>window.__deny=false);
   if(width===390){
    await consent.check();await record.click();await stop.waitFor();await transcribe.waitFor({timeout:16000});
    assert.equal(clips,1);assert.equal(await page.evaluate(()=>window.__streams.every(s=>s.getTracks().every(t=>t.readyState==="ended"))),true);
    await cloud.getByRole("button",{name:"Discard recording"}).click();await record.waitFor();
   }
   // Closing the floating drawer discards a recording and revokes consent.
   await consent.check();await record.click();await stop.waitFor();
   assert.equal(await nav.getByRole("textbox",{name:"Review your command"}).isEnabled(),false);
   await nav.getByRole("button",{name:"Close assistant"}).click();await nav.waitFor({state:"hidden"});
   await page.waitForFunction(()=>window.__streams.every(s=>s.getTracks().every(t=>t.readyState==="ended")));
   assert.equal(clips,1);await open();await nav.getByRole("button",{name:"Open voice conversation"}).click();await nav.getByRole("button",{name:"Start voice session"}).click();await cloud.waitFor();assert.equal(await consent.isChecked(),false);assert.equal(await record.isEnabled(),false);
   // Cancel/end discards short capture with no upload.
   await consent.check();await record.click();await stop.waitFor();await page.waitForTimeout(700);await stop.click();await transcribe.waitFor();await nav.getByRole("button",{name:"End session"}).click();assert.equal(clips,1);assert.equal(await cloud.count(),0);assert.equal(await nav.getByRole("button",{name:"Open voice conversation"}).isVisible(),true);
   await nav.getByRole("button",{name:"Close assistant"}).click();await nav.waitFor({state:"hidden"});
   if(width<768)await page.getByRole("button",{name:"Workspace menu",exact:true}).click();
   await page.getByRole("button",{name:"Style assist",exact:true}).click();await page.getByRole("combobox",{name:"Choose a customer"}).click();await page.getByRole("option",{name:/Example customer/}).click();
   const stylistPanel=page.getByRole("region",{name:"Talk to the stylist"});await stylistPanel.getByRole("button",{name:/Talk to your stylist/}).click();await stylistPanel.getByRole("button",{name:"Start voice session"}).click();const fallback=stylistPanel.getByRole("region",{name:"Optional cloud microphone"});await fallback.waitFor();
   await fallback.getByLabel(/I consent to send this short/).check();await fallback.getByRole("button",{name:"Record voice"}).click();await fallback.getByRole("button",{name:"Stop recording"}).waitFor();await page.waitForTimeout(750);await fallback.getByRole("button",{name:"Stop recording"}).click();await fallback.getByRole("button",{name:"Transcribe clip"}).click();await page.waitForFunction(()=>document.querySelector("#stylist-message")?.value==="Suggest a modest neckline.");assert.equal(clips,2);assert.equal(stylist,0);assert.equal(await stylistPanel.getByRole("button",{name:"Send to stylist"}).isEnabled(),false);assert.equal(await stylistPanel.getByLabel(/I reviewed the text/).isChecked(),false);
   if(process.env.STYLE_CAPTURE_DIR)await stylistPanel.screenshot({path:process.env.STYLE_CAPTURE_DIR+"/mobile-transcript-"+width+".png",style:'body *{visibility:hidden!important} section[aria-label="Talk to the stylist"],section[aria-label="Talk to the stylist"] *{visibility:visible!important}'});
   await stylistPanel.getByRole("button",{name:"End session"}).click();assert.equal(await page.evaluate(()=>window.__streams.every(s=>s.getTracks().every(t=>t.readyState==="ended"))),true);
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
   // No microphone API means typed fallback (still no attempts).
   cap=false;await page.reload();await open();await nav.getByRole("button",{name:"Open voice conversation"}).click();await nav.getByRole("button",{name:"Start voice session"}).click();await nav.getByText(/Today's free voice capacity is unavailable/).waitFor();assert.equal(clips,2);
   if(width===390){cap=true;await page.addInitScript(()=>{window.AudioWorkletNode=undefined;});await page.reload();await open();await nav.getByRole("button",{name:"Open voice conversation"}).click();await nav.getByRole("button",{name:"Start voice session"}).click();await nav.getByText(/Microphone capture is not supported here/).waitFor();assert.equal(await page.evaluate(()=>window.__micRequests),0);}
   console.log(width+"px: real browser fake-device AudioWorklet PCM, consent, explicit transcribe, editable separate draft, blur/deny/end/close stop microphone, cap fallback, no actual external request");
  }finally{await context.close();}
 }
}finally{await browser.close();}})().catch(e=>{console.error(e);process.exitCode=1});
