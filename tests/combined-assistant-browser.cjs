const { dismissSeasonalGreeting } = require("./fixture-dismiss-new-year.cjs");
const {accountConsentFixture}=require("./fixture-account-consent.cjs");
const {createHash,randomUUID}=require("node:crypto"),assert=require("node:assert/strict"),{chromium}=require("playwright");
const base=new URL(process.env.STUDIO_TEST_URL||"http://127.0.0.1:3293");assert.equal(base.hostname,"127.0.0.1");
(async()=>{const browser=await chromium.launch({headless:true,executablePath:process.env.STUDIO_TEST_CHROMIUM,args:["--no-sandbox","--use-fake-device-for-media-stream","--use-fake-ui-for-media-stream"]});try{
 for(const [width,height] of [[390,820],[1440,950]]){
  const context=await browser.newContext({viewport:{width,height},deviceScaleFactor:1,isMobile:width<768,hasTouch:width<768,reducedMotion:"reduce",serviceWorkers:"block",permissions:["microphone"]});
  const page=await context.newPage();await dismissSeasonalGreeting(page);
  try{
   const user={id:"fixture-owner",role:"madam",fullName:"Example Owner",email:"owner@example.invalid",shopId:"fixture-studio",shop:{id:"fixture-studio",name:"Example Atelier",currency:"GHS",plan:"enterprise"}};
   const customer={id:"fixture-customer",name:"Example customer",phone:"",email:""};
   const keys=["dashboard","orders","payments","customers","board","fittings","tasks","team","settings","costing","quote","style-assist","messages","projection","assets","contacts","asset-register","accra-runs","community","curriculum","webinars","progress","portfolio","certificate"],enabled=Object.fromEntries(keys.map(k=>[k,true])),access=Object.fromEntries(keys.map(k=>[k,{view:true,edit:true}]));
   let clips=0,summary=0,stylist=0,model=0,writes=0,nextText="",modelMode="advice",withdraw=false,identity=user;
   const scope=createHash("sha256").update(user.id+":"+user.shopId).digest("hex");
   let memory={revision:randomUUID(),preferences:{language:"neutral",tone:"concise",garmentAudience:"unspecified",designStyle:"unspecified",workHabit:"unspecified"}};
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
     if(req.method()==="GET")return route.fulfill({json:{enabled:true,available:true,handsFree:true}});
     assert.equal(req.method(),"POST");clips++;const b=req.postDataBuffer();assert.ok(b.length>=8044&&b.length<=384044);assert.equal(b.subarray(0,4).toString(),"RIFF");assert.equal(b.readUInt32LE(4),b.length-8);assert.equal(b.readUInt16LE(20),1);assert.equal(b.readUInt16LE(22),1);assert.equal(b.readUInt32LE(24),16000);assert.equal(b.readUInt16LE(34),16);assert.equal(b.readUInt32LE(40),b.length-44);assert.equal(req.headers()["content-type"],"audio/wav");assert.equal(req.headers()["x-sewsiness-audio-consent"],"yes");assert.equal(req.headers()["x-sewsiness-hands-free"],"yes");assert.equal(req.headers()["x-sewsiness-standing-revision"],width===1440?"11111111-1111-4111-8111-111111111111":undefined);assert.equal(url.search,"");
     return route.fulfill({json:{text:nextText}});
    }
    if(url.pathname==="/api/auth/me")return route.fulfill({json:{user:identity}});
    if(url.pathname==="/api/auth/account-consent")return route.fulfill({json:accountConsentFixture(user,{standing:width===1440&&!withdraw,adult:!withdraw,revision:withdraw?"22222222-2222-4222-8222-222222222222":"11111111-1111-4111-8111-111111111111"})});
    if(url.pathname==="/api/auth/assistant-preferences"){
     if(req.method()==="GET")return route.fulfill({json:{scope,available:true,memory}});
     assert.equal(req.method(),"PUT");const body=req.postDataJSON();assert.equal(body.consent,true);assert.equal(body.scope,scope);assert.equal(body.expectedRevision,memory.revision);writes++;memory={revision:randomUUID(),preferences:body.preferences};return route.fulfill({json:{scope,available:true,memory}});
    }
    if(url.pathname==="/api/studio-assistant/professional"){
     if(req.method()==="GET")return route.fulfill({json:{enabled:true,available:true}});
     assert.equal(req.method(),"POST");assert.equal(req.headers()["x-sewsiness-standing-revision"],width===1440?"11111111-1111-4111-8111-111111111111":undefined);assert.equal(req.headers()["x-sewsiness-automatic-turn"],"yes");model++;assert.deepEqual(req.postDataJSON(),{text:"what fabric is suitable for a dress",consent:true});
     if(modelMode==="error")return route.fulfill({status:503,json:{error:"fixture"}});
     return route.fulfill({json:modelMode==="proposal"?{intent:"prepare_order",reply:"Review the suggested request."}:{intent:"clarify",reply:"Choose breathable cotton or linen for comfortable dresses."}});
    }
    if(url.pathname==="/api/studio-assistant/summary"){assert.equal(url.search,"?topic=orders&period=overdue");summary++;return route.fulfill({json:{count:2,asOf:new Date().toISOString(),scope:{userId:user.id,shopId:user.shopId,role:user.role}}});}
    if(url.pathname==="/api/style-assist/conversation"){if(req.method()==="POST"){stylist++;return route.fulfill({json:{reply:"A round neckline."}});}return route.fulfill({json:{enabled:true,textRemaining:9}});}
    if(!["GET","HEAD"].includes(req.method()))return route.abort();
    if(!url.pathname.startsWith("/api/"))return route.continue();
    return route.fulfill({json:fixtures[url.pathname]??[]});
   });
   await page.goto(new URL("/app",base).href);
   const launcher=page.getByRole("button",{name:"Ask Sewsiness",exact:true}),nav=page.getByRole("dialog",{name:"Ask Sewsiness"});
   await launcher.waitFor();await launcher.click();await nav.waitFor();await nav.getByRole("button",{name:"Open voice conversation"}).click();
   const panel=nav.getByRole("region",{name:"Hands-free studio conversation"});await panel.waitFor();
   const consent=panel.getByLabel(/automatically send short non-private clips/),professional=panel.getByLabel(/Also allow approved generic/),start=panel.getByRole("button",{name:"Start hands-free"});
   const talk=async(input,pro=false)=>{nextText=input;if(width===390){await consent.check();await professional.waitFor();if(pro)await professional.check();}else{await panel.getByText(/Your saved privacy choices allow automatic Cloudflare transcription/).waitFor();await panel.getByText(/Your saved privacy choices allow vetted generic professional/).waitFor();assert.equal(await consent.count(),0);assert.equal(await professional.count(),0);}await start.click();await panel.getByRole("button",{name:"Stop hands-free"}).waitFor();await start.waitFor({timeout:30000});};
   const log=nav.getByRole("log",{name:"Conversation"});
   if(process.env.STYLE_CAPTURE_DIR){if(width===390)await professional.waitFor();else await panel.getByText(/Your saved privacy choices allow vetted generic professional/).waitFor();await nav.screenshot({path:process.env.STYLE_CAPTURE_DIR+"/combined-consent-"+width+".png"});}
   if(width===390){
    await talk("What fabric is suitable for a dress?");assert.equal(model,0);assert.equal(clips,1);assert.equal(await professional.isChecked(),false);
    await talk("What fabric is suitable for a dress?",true);await log.getByText("Choose breathable cotton or linen for comfortable dresses.").waitFor();assert.equal(model,1);assert.equal(clips,2);
    await talk("How many orders are overdue?",true);await log.getByText("You have 2 overdue orders (Ghana time).",{exact:true}).waitFor();assert.equal(summary,1);assert.equal(model,1);
    await talk("I prefer friendly tone",true);const proposal=nav.getByRole("region",{name:"Review suggested preference"});await proposal.waitFor();assert.equal(writes,0);assert.equal(await proposal.getByRole("button",{name:"Save preference"}).isEnabled(),false);await proposal.getByRole("checkbox").check();await proposal.getByRole("button",{name:"Save preference"}).click();await log.getByText(/Preference saved for your account/).waitFor();assert.equal(writes,1);assert.equal(memory.preferences.tone,"friendly");assert.equal(model,1);
   }else{
    await talk("What fabric is suitable for my customer?",true);assert.equal(model,0);
    modelMode="proposal";await talk("What fabric is suitable for a dress?",true);assert.equal(model,1);assert.equal(summary,0);assert.equal(await nav.getByRole("button",{name:"Open page"}).count(),0);assert.equal(await nav.getByRole("textbox",{name:"Review your command"}).inputValue(),"Prepare a new order");
    modelMode="error";await talk("What fabric is suitable for a dress?",true);await log.getByText("Professional advice is unavailable. Use the local assistant or try again later.").waitFor();await page.waitForTimeout(500);assert.equal(model,2);assert.equal(summary,0);
    await talk("How many orders are overdue?",true);await log.getByText("You have 2 overdue orders (Ghana time).",{exact:true}).waitFor();assert.equal(model,2);assert.equal(summary,1);
   }
   assert.equal(clips,4);assert.equal(stylist,0);assert.equal(await page.evaluate(()=>window.__streams.every(s=>s.getTracks().every(t=>t.readyState==="ended"))),true);if(width===390)assert.equal(await professional.isChecked(),false);else{assert.equal(await professional.count(),0);nextText="What fabric is suitable for a dress?";await start.click();await panel.getByText("Listening… pause when finished").waitFor();withdraw=true;await panel.getByText(/Your saved voice privacy choice changed/).waitFor({timeout:15000});assert.equal(clips,4);assert.equal(model,2);assert.ok(await page.evaluate(()=>window.__streams.every(s=>s.getTracks().every(t=>t.readyState==="ended"))));}
   if(process.env.STYLE_CAPTURE_DIR)await nav.screenshot({path:process.env.STYLE_CAPTURE_DIR+"/combined-assistant-"+width+".png"});
   // The old account's consent cannot be reused after switching account/studio.
   if(width===1440){withdraw=false;identity={...user,id:"fixture-other-user",shopId:"fixture-other-studio",shop:{...user.shop,id:"fixture-other-studio"}};await page.reload();await launcher.waitFor();await launcher.click();await nav.waitFor();await nav.getByRole("button",{name:"Open voice conversation"}).click();await panel.waitFor();await consent.waitFor();assert.equal(await consent.isChecked(),false);assert.equal(await start.isEnabled(),false);assert.equal(await log.getByText(/You have 2 overdue orders/).count(),0);assert.equal(clips,4);assert.equal(model,2);}
   console.log(width+"px: hands-free only explicit model opt-in, private local facts, preference save review, no automatic navigation or remote writes");
  }finally{await context.close();}
 }
}finally{await browser.close();}})().catch(e=>{console.error(e);process.exitCode=1});
