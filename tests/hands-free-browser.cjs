const {accountConsentFixture}=require("./fixture-account-consent.cjs");
const assert=require("node:assert/strict"),{chromium}=require("playwright");
const base=new URL(process.env.STUDIO_TEST_URL||"http://127.0.0.1:3293");assert.equal(base.hostname,"127.0.0.1");
(async()=>{const browser=await chromium.launch({headless:true,executablePath:process.env.STUDIO_TEST_CHROMIUM,args:["--no-sandbox","--use-fake-device-for-media-stream","--use-fake-ui-for-media-stream"]});try{
 for(const [width,height] of [[390,820],[1440,950]]){
  const context=await browser.newContext({viewport:{width,height},deviceScaleFactor:1,isMobile:width<768,hasTouch:width<768,reducedMotion:"reduce",serviceWorkers:"block",permissions:["microphone"]});
  const page=await context.newPage();
  try{
   const user={id:"fixture-owner",role:"madam",fullName:"Example Owner",email:"owner@example.invalid",shopId:"fixture-studio",shop:{id:"fixture-studio",name:"Example Atelier",currency:"GHS",plan:"enterprise"}};
   const customer={id:"fixture-customer",name:"Example customer",phone:"",email:""};
   const keys=["dashboard","orders","payments","customers","board","fittings","tasks","team","settings","costing","quote","style-assist","messages","projection","assets","contacts","asset-register","accra-runs","community","curriculum","webinars","progress","portfolio","certificate"],enabled=Object.fromEntries(keys.map(k=>[k,true])),access=Object.fromEntries(keys.map(k=>[k,{view:true,edit:true}]));
   let clips=0,summary=0,stylist=0,cap=true,mode=true,fail=false,localCooldown=false,lastSuccess=0;
   const settings={currency:"GHS",studioName:"Example Atelier"};
   const fixtures={"/api/auth/account-consent":accountConsentFixture(user),"/api/auth/me":{user},"/api/menu-settings":enabled,"/api/role-access":{role:"madam",access},"/api/dashboard":{orders:[],payments:[],fittings:[],tasks:[],users:[],customers:[customer],settings,styleConcepts:[]},"/api/settings":settings,"/api/platform-settings":{},"/api/orders":[],"/api/customers":[customer],"/api/customers/fixture-customer":{customer,orders:[],measurements:[],feedback:[],styleConcepts:[]},"/api/style-assist/status":{conversationEnabled:true,plan:"trial",textProvider:"cloudflare",imageProvider:"cloudflare",period:"entire trial",imagePeriod:"trial month 1 of 3",textReady:true,imageReady:true,textRemaining:9,imageRemaining:3},"/api/plan":{plan:"enterprise"},"/api/auth/assistant-preferences":{available:false,memory:null,scope:"a".repeat(64)}};
   await page.addInitScript(()=>{
    window.SpeechRecognition=undefined;window.__streams=[];window.__micRequests=0;window.__deny=false;
    const get=navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
    navigator.mediaDevices.getUserMedia=async input=>{window.__micRequests++;if(window.__deny)throw new DOMException("Denied","NotAllowedError");const ac=new AudioContext(),dest=ac.createMediaStreamDestination(),osc=ac.createOscillator(),gain=ac.createGain();osc.connect(gain);gain.connect(dest);gain.gain.value=0.1;osc.start();gain.gain.setValueAtTime(0,ac.currentTime+0.8);await ac.resume();const s=dest.stream;window.__streams.push(s);const track=s.getAudioTracks()[0],stop=track.stop.bind(track);track.stop=()=>{stop();void ac.close();};return s;};
    if(window.speechSynthesis){window.__localVoice=false;window.__spoken=0;window.__playing=false;window.SpeechSynthesisUtterance=class{constructor(text){this.text=text;}};window.speechSynthesis.getVoices=()=>window.__localVoice?[{localService:true,lang:"en-GH"}]:[];window.speechSynthesis.speak=u=>{if(!window.__localVoice)throw Error("Unexpected audio");if(!window.__streams.every(s=>s.getTracks().every(t=>t.readyState==="ended")))throw Error("Microphone during playback");window.__spoken++;window.__playing=true;setTimeout(()=>{window.__playing=false;u.onend?.();},1000);};window.speechSynthesis.cancel=()=>{window.__playing=false;};}
   });
   await page.route("**/*",async route=>{
    const req=route.request(),url=new URL(req.url());if(url.origin!==base.origin)return route.abort();
    if(url.pathname==="/api/auth/studio-activity")return route.fulfill({json:{ok:true}});
    if(url.pathname==="/api/studio-assistant/speech"){
     if(req.method()==="GET")return route.fulfill({json:{enabled:true,available:cap,handsFree:mode}});
     assert.equal(req.method(),"POST");clips++;const b=req.postDataBuffer();assert.ok(b.length>=8044&&b.length<=384044);assert.equal(b.subarray(0,4).toString(),"RIFF");assert.equal(b.readUInt32LE(4),b.length-8);assert.equal(b.readUInt16LE(20),1);assert.equal(b.readUInt16LE(22),1);assert.equal(b.readUInt32LE(24),16000);assert.equal(b.readUInt16LE(34),16);assert.equal(b.readUInt32LE(40),b.length-44);assert.equal(req.headers()["content-type"],"audio/wav");assert.equal(req.headers()["x-sewsiness-audio-consent"],"yes");assert.equal(req.headers()["x-sewsiness-hands-free"],"yes");assert.equal(url.search,"");
     if(fail)return route.fulfill({status:503,json:{error:"fixture failure"}});if(localCooldown&&lastSuccess)assert.ok(Date.now()-lastSuccess>=15000,"server cooldown not respected");lastSuccess=localCooldown?Date.now():0;return route.fulfill({json:{text:clips%2===1||width===390&&clips===4?"How many orders are overdue?":"Prepare a new order for tomorrow"}});
    }
    if(url.pathname==="/api/studio-assistant/summary"){summary++;return route.fulfill({json:{count:2,asOf:new Date().toISOString(),scope:{userId:user.id,shopId:user.shopId,role:user.role}}});}
    if(url.pathname==="/api/style-assist/conversation"){if(req.method()==="POST"){stylist++;return route.fulfill({json:{reply:"A round neckline."}});}return route.fulfill({json:{enabled:true,textRemaining:9}});}
    if(!["GET","HEAD"].includes(req.method()))return route.abort();
    if(!url.pathname.startsWith("/api/"))return route.continue();
    return route.fulfill({json:fixtures[url.pathname]??[]});
   });
   await page.goto(new URL("/app",base).href);
   const launcher=page.getByRole("button",{name:"Ask Sewsiness",exact:true}),nav=page.getByRole("dialog",{name:"Ask Sewsiness"});
   const open=async()=>{await launcher.waitFor();await launcher.click();await nav.waitFor();await nav.getByRole("button",{name:"Open voice conversation"}).click();};await open();
   const panel=nav.getByRole("region",{name:"Hands-free studio conversation"});await panel.waitFor();
   const consent=panel.getByRole("checkbox"),start=panel.getByRole("button",{name:"Start hands-free"}),stop=panel.getByRole("button",{name:"Stop hands-free"});
   assert.equal(await start.isEnabled(),false);assert.equal(await page.evaluate(()=>window.__micRequests),0);
   if(process.env.STYLE_CAPTURE_DIR)await nav.screenshot({path:process.env.STYLE_CAPTURE_DIR+"/hands-free-"+width+".png"});
   await consent.check();await start.click();await stop.waitFor();await panel.getByText("Listening… pause when finished").waitFor();
   await page.waitForFunction(()=>window.__streams.length>=1);
   // Synthetic local PCM tone followed by silence triggers exactly one automatic clip.
   await nav.getByRole("log",{name:"Conversation"}).getByText(/2 overdue orders/).waitFor({timeout:15000});
   assert.equal(clips,1);assert.equal(summary,1);
   await panel.getByText(/No on-device reading voice/).waitFor();
   assert.equal(await page.evaluate(()=>window.__streams.every(s=>s.getTracks().every(t=>t.readyState==="ended"))),true);
   assert.equal(await consent.isChecked(),false);
   // A request for a form stages only a review, no navigation or write/preparation call.
   await consent.check();await start.click();await nav.getByRole("button",{name:"Open page"}).waitFor({timeout:15000});assert.equal(clips,2);assert.equal(summary,1);assert.equal(stylist,0);
   await panel.getByText(/No on-device reading voice/).waitFor();await nav.getByRole("button",{name:"Cancel",exact:true}).click();
   // Close during capture releases microphone without a POST.
   await consent.check();await start.click();await panel.getByText("Listening… pause when finished").waitFor();
   await nav.getByRole("button",{name:"Close assistant"}).click();await nav.waitFor({state:"hidden"});await page.waitForFunction(()=>window.__streams.every(s=>s.getTracks().every(t=>t.readyState==="ended")));assert.equal(clips,2);
   await open();await panel.waitFor();assert.equal(await consent.isChecked(),false);
   await page.evaluate(()=>window.__deny=true);await consent.check();await start.click();await panel.getByText(/Could not access the microphone/).waitFor();assert.equal(clips,2);assert.equal(await consent.isChecked(),false);
   await page.evaluate(()=>window.__deny=false);await consent.check();await start.click();await panel.getByText("Listening… pause when finished").waitFor();await page.evaluate(()=>window.dispatchEvent(new Event("blur")));await start.waitFor();assert.equal(clips,2);
   // Local playback keeps microphone fully released, then automatically opens
   // a second turn after playback; the command still never opens on its own.
   if(width===1440){
    await page.evaluate(()=>{window.__localVoice=true;window.speechSynthesis.dispatchEvent(new Event("voiceschanged"));});
    localCooldown=true;await consent.check();await start.click();await panel.getByText("Microphone off · reading reply…").waitFor();
    const count=await page.evaluate(()=>window.__streams.length);await page.waitForTimeout(400);assert.equal(await page.evaluate(()=>window.__streams.length),count);assert.ok(await page.evaluate(()=>window.__streams.every(s=>s.getTracks().every(t=>t.readyState==="ended"))));
    await panel.getByText(/Ready in \d+ sec/).waitFor();assert.equal(clips,3);await page.waitForTimeout(800);assert.equal(clips,3);assert.equal(await page.evaluate(()=>window.__streams.length),count);assert.ok(await page.evaluate(()=>window.__streams.every(s=>s.getTracks().every(t=>t.readyState==="ended"))));if(process.env.STYLE_CAPTURE_DIR)await nav.screenshot({path:process.env.STYLE_CAPTURE_DIR+"/hands-cooldown-"+width+".png"});await nav.getByRole("button",{name:"Open page"}).waitFor({timeout:25000});await panel.getByText(/Review the action on screen/).waitFor();assert.equal(clips,4);assert.equal(summary,2);assert.equal(stylist,0);assert.equal(await page.evaluate(()=>window.__spoken),2);
   }
   // An uncertain provider error ends the session without retry.
   if(width===390){fail=true;await consent.check();await start.click();await panel.getByText(/Voice could not complete/).waitFor({timeout:15000});await page.waitForTimeout(1000);assert.equal(clips,3);assert.equal(await consent.isChecked(),false);fail=false;
    await page.evaluate(()=>{window.__localVoice=true;window.speechSynthesis.dispatchEvent(new Event("voiceschanged"));});
    await consent.check();await start.click();await panel.getByText(/Ready in \d+ sec/).waitFor({timeout:15000});assert.equal(clips,4);const count=await page.evaluate(()=>window.__streams.length);if(process.env.STYLE_CAPTURE_DIR)await nav.screenshot({path:process.env.STYLE_CAPTURE_DIR+"/hands-cooldown-"+width+".png"});
    await nav.getByRole("button",{name:"Close assistant"}).click();await nav.waitFor({state:"hidden"});await page.waitForTimeout(16000);assert.equal(clips,4);assert.equal(await page.evaluate(()=>window.__streams.length),count);await open();await panel.waitFor();assert.equal(await consent.isChecked(),false);
   }
   mode=false;await page.reload();await open();await page.waitForTimeout(1000);assert.equal(await panel.count(),0);mode=true;
   cap=false;await page.reload();await open();await page.waitForTimeout(1000);assert.equal(await panel.count(),0);
   console.log(width+"px: auto PCM pause, summary, no automatic navigation/prepare, close/denial/blur release, unavailable fallback");
  }finally{await context.close();}
 }
}finally{await browser.close();}})().catch(e=>{console.error(e);process.exitCode=1});
