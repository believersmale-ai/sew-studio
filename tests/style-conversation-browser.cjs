const {accountConsentFixture}=require("./fixture-account-consent.cjs");
const assert = require("node:assert/strict");
const {randomUUID,createHash}=require("node:crypto");
const {chromium}=require("playwright");
const base=new URL(process.env.STUDIO_TEST_URL||"http://127.0.0.1:3268");
assert.equal(base.hostname,"127.0.0.1");
const before=process.env.STYLE_BASELINE==="1";
(async()=>{
const browser=await chromium.launch({headless:true,executablePath:process.env.STUDIO_TEST_CHROMIUM,args:["--no-sandbox","--disable-dev-shm-usage"]});
try{
 for(const [width,height] of [[390,780],[1440,900]]){
  const phone=width<768;
  const page=await browser.newPage({viewport:{width,height},deviceScaleFactor:1,isMobile:phone,hasTouch:phone,reducedMotion:"reduce",serviceWorkers:"block"});
  try{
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
   const fixtures={"/api/auth/me":{user},"/api/menu-settings":enabled,"/api/role-access":{role:"madam",access},"/api/dashboard":{orders:[order,second,missing],payments:[],fittings:[],tasks:[],users:[],customers:[customer],settings,styleConcepts:[]},"/api/settings":settings,"/api/platform-settings":{},"/api/orders":[order,second,missing],"/api/customers":[customer],"/api/customers/fixture-customer":{customer,orders:[order],measurements:[{id:"fixture-measurement",dateTaken:"2026-12-20",unit:"in",bust:36,waist:30,hip:39}],feedback:[],styleConcepts:[]},"/api/style-assist/status":{conversationEnabled:true,plan:"trial",textProvider:"cloudflare",imageProvider:"cloudflare",period:"entire trial",imagePeriod:"trial month 1 of 3",textReady:true,imageReady:true,textRemaining:9,imageRemaining:3},"/api/plan":{plan:"enterprise"}};
   let requests=0,remaining=9,activeIdentity=user,memories=new Map(),memoryWrites=0,memoryRevision=null;
   const identityScope=()=>createHash("sha256").update(`${activeIdentity.id}:${activeIdentity.shopId}`).digest("hex");
   if(process.env.STUDIO_VOICE_NAV_TEST!=="1"){memoryRevision=randomUUID();memories.set(identityScope(),{revision:memoryRevision,preferences:{language:"en-GH",tone:"concise",garmentAudience:"menswear",designStyle:"classic",workHabit:"step-by-step"}});memoryWrites=1;}
   const voiceSupported=width===1440;
   await page.addInitScript(({voiceSupported})=>{
     window.__spoken=[];window.__speechStarted=0;
     window.SpeechRecognition=voiceSupported?class LocalRecognition {
       static async available({processLocally,langs}) {if(!processLocally)throw Error("Remote forbidden");return langs[0]==="en-GB"?"available":"unavailable";}
       processLocally=false;
       start(){if(!this.processLocally)throw Error("Remote forbidden");window.__speechStarted++;setTimeout(()=>{this.onresult?.({results:[[{transcript:window.__speechTranscript??"Can we make a round neckline?"}]]});this.onend?.();},50)}
       abort(){} stop(){this.onend?.();}
     }:undefined;
     window.speechSynthesis.getVoices=()=>voiceSupported?[{localService:true,lang:"en-GB"}]:[];
     window.speechSynthesis.speak=(msg)=>{window.__spoken.push(msg.text);setTimeout(()=>msg.onend?.(),50);};
     window.speechSynthesis.cancel=()=>{};
     window.SpeechSynthesisUtterance=class {constructor(text){this.text=text;}}
   },{voiceSupported});
   await page.route("**/*",async route=>{
     const req=route.request(),url=new URL(req.url());
     if(url.origin!==base.origin)return route.abort();
     if(url.pathname==="/api/auth/account-consent")return route.fulfill({json:accountConsentFixture(activeIdentity,{standing:width===1440})});
     if(url.pathname==="/api/auth/me")return route.fulfill({json:{user:activeIdentity}});
     if(url.pathname==="/api/auth/assistant-preferences"){
       const scope=identityScope();let memory=memories.get(scope)??null;if(req.method()==="GET")return route.fulfill({json:{available:true,scope,memory}});const d=req.postDataJSON();assert.equal(d.scope,scope);assert.equal(d.expectedRevision,memory?.revision??null);if(req.method()==="PUT"){assert.equal(d.consent,true);assert.equal(Object.keys(d.preferences).sort().join(","),"designStyle,garmentAudience,language,tone,workHabit");memory={revision:randomUUID(),preferences:d.preferences};memories.set(scope,memory);memoryRevision=memory.revision;memoryWrites++;}else if(req.method()==="DELETE"){memories.delete(scope);memory=null;memoryWrites++;}else throw Error("Unexpected memory mutation");return route.fulfill({json:{scope,available:true,memory}});
     }
     if(url.pathname==="/api/style-assist/conversation"){
       if(req.method()==="GET")return route.fulfill({json:{enabled:true,provider:"cloudflare",textRemaining:remaining}});
       const data=req.postDataJSON();assert.equal(data.customerId,"fixture-customer");assert.equal(data.consent,true);assert.equal(req.headers()["x-sewsiness-standing-revision"],width===1440&&requests===1?"11111111-1111-4111-8111-111111111111":undefined);assert.equal(data.turns.length,requests===0?1:3);assert.equal(data.garmentAudience,requests===0?"menswear":"womenswear");assert.equal(data.memoryRevision,requests===0?memoryRevision:undefined);assert.equal(data.memoryConsent,requests===0?true:undefined);assert.equal(data.approvedPreferences,undefined);assert.doesNotMatch(JSON.stringify(data.turns),/fixture|Sample customer|measurement/);requests++;remaining--;
       return route.fulfill({json:{reply:requests===1?"A round neckline is a practical option.":"Cotton poplin gives the neckline clean structure."}});
     }
     if(req.method()==="POST" && url.pathname==="/api/style-assist/generate"){
       const data=req.postDataJSON();assert.equal(data.customerId,"fixture-customer");assert.equal(data.request.garmentType,"Evening dress");
       if(data.mode==="ai")assert.equal(data.consent,true);
       return route.fulfill({json:{source:data.mode,dataConfidence:"Good",confidenceNote:"Review measurements with the customer.",concepts:[{conceptName:"Tailored evening dress",silhouette:"A-line",neckline:"Boat",sleeveStyle:"Three-quarter",length:"Midi",fabric:"Cotton",colour:"Burgundy",detailing:"Clean seams",embellishment:"Gold trim",whyThisMayWork:"A balanced silhouette with a comfortable fit.",fitConsiderations:"Confirm ease separately.",designDirection:"Keep structure at the shoulders."}]}});
     }
     if(!["GET","HEAD"].includes(req.method()))return route.abort();
     if(!url.pathname.startsWith("/api/"))return route.continue();
     return route.fulfill({json:fixtures[url.pathname]??[]});
   });
   if(phone){access.payments.view=false;}
   await page.goto(new URL("/app",base).href);
   if(process.env.STUDIO_VOICE_NAV_TEST==="1"){
     const nav=page.getByRole("region",{name:"Studio voice navigation"});await nav.waitFor();await nav.getByRole("button",{name:/Ask Sewsiness/}).click();
     const command=nav.getByRole("textbox",{name:"Review your command"}),review=nav.getByRole("button",{name:"Review action"});
     await command.fill("delete all orders");await review.click();await nav.getByRole("alert").waitFor();assert.equal(await nav.getByRole("button",{name:"Open page"}).count(),0);
     if(phone){await command.fill("show finance");await review.click();assert.equal(await nav.getByRole("button",{name:"Open page"}).count(),0);}
     const panel=nav.getByRole("region",{name:"Personalize your assistant"});await panel.getByRole("button",{name:/Personalize your assistant/}).click();const save=panel.getByRole("button",{name:"Save preferences"});assert.equal(await save.isEnabled(),false);await panel.getByLabel("Language preference").selectOption("en-GH");await panel.getByLabel("Reply tone").selectOption("concise");await panel.getByLabel("Garment style preference").selectOption("menswear");await panel.getByLabel("Design look").selectOption("classic");await panel.getByLabel("How I like guidance").selectOption("step-by-step");assert.equal(memoryWrites,0);await panel.getByLabel(/I choose to remember/).check();await save.click();await panel.getByText(/Currently remembered:/).waitFor();assert.equal(memoryWrites,1);
     if(process.env.STYLE_CAPTURE_DIR)await panel.screenshot({path:process.env.STYLE_CAPTURE_DIR+"/personalization-"+width+".png",style:'body *{visibility:hidden!important} section[aria-label="Personalize your assistant"],section[aria-label="Personalize your assistant"] *{visibility:visible!important}'});
     await nav.getByRole("button",{name:"Start voice session"}).click();assert.equal(await page.evaluate(()=>window.__speechStarted),0);
     if(voiceSupported){await page.evaluate(()=>window.__speechTranscript="show overdue orders");await nav.getByLabel(/Allow the microphone locally/).check();await nav.getByRole("button",{name:"Speak (up to 15 seconds)",exact:true}).click();await page.waitForFunction(()=>document.querySelector("#studio-assistant-command").value==="show overdue orders");assert.equal(await page.evaluate(()=>window.__speechStarted),1);await page.evaluate(()=>{window.__speechStarted=0;window.__speechTranscript=undefined;});}else await command.fill("show overdue orders");await review.click();await nav.getByRole("button",{name:"Open page"}).waitFor();
     if(process.env.STYLE_CAPTURE_DIR)await nav.getByRole("region",{name:"In-app voice session"}).screenshot({path:process.env.STYLE_CAPTURE_DIR+"/studio-command-"+width+".png",style:'body *{visibility:hidden!important} section[aria-label="In-app voice session"],section[aria-label="In-app voice session"] *{visibility:visible!important}'});
     await nav.getByRole("button",{name:"Open page"}).click();await page.evaluate(()=>window.__spoken=[]);await page.getByRole("heading",{name:"Orders",exact:true}).first().waitFor();
     assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
   }
   if(phone) {await page.getByRole("button",{name:"Workspace menu",exact:true}).click();}
   await page.getByRole("button",{name:"Style assist",exact:true}).click();
   if(process.env.STUDIO_VOICE_NAV_TEST==="1"){
     const strip=page.getByRole("region",{name:"Studio voice navigation"});
     await strip.waitFor();
     const toggle=strip.getByRole("button",{name:/Ask Sewsiness/});
     const target=await toggle.boundingBox();assert.ok(target&&target.width>=44&&target.height>=44&&target.y>=0&&target.y+target.height<=height,"Voice entry visible before customer selection");
     assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
     if(process.env.STYLE_CAPTURE_DIR)await page.screenshot({path:process.env.STYLE_CAPTURE_DIR+"/style-assist-entry-"+width+".png"});
   }
   await page.getByRole("combobox",{name:"Choose a customer"}).click();
   await page.getByRole("option",{name:/Sample customer/}).click();
   await page.getByRole("button",{name:"Menswear",exact:true}).click();
   const section=page.getByRole("region",{name:"Talk to the stylist"});
   await section.waitFor();await section.getByRole("button",{name:/Talk to your stylist/}).click();
   const send=section.getByRole("button",{name:"Send to stylist"}),text=section.getByRole("textbox",{name:"Your garment-only message"}),consent=section.getByLabel(/I reviewed the text/);
   assert.equal(await send.isEnabled(),false);
   assert.equal(await section.getByLabel("Garment style").inputValue(),"menswear");
   await section.getByRole("button",{name:"Start voice session"}).click();await section.getByText(voiceSupported?"Voice session active":"Text fallback active",{exact:true}).waitFor();assert.equal(await page.evaluate(()=>window.__speechStarted),0);
   if(voiceSupported){
     const mic=section.getByRole("button",{name:/Speak/});await mic.waitFor();assert.equal(await mic.isEnabled(),false);await section.getByLabel(/Allow the microphone locally/).check();await mic.click();await page.waitForFunction(()=>document.querySelector("#stylist-message").value.includes("round neckline"));assert.equal(await page.evaluate(()=>window.__speechStarted),1);assert.equal(requests,0);await section.getByLabel(/Read replies aloud/).check();
   }else{await section.getByText(/Local speech recognition is not available/).waitFor();await text.fill("Can we make a round neckline?");}
   if(width===390){assert.equal(await send.isEnabled(),false);await consent.check();await text.fill("Can we make a softer round neckline?");assert.equal(await send.isEnabled(),false);await consent.check();}else{await section.getByText(/Your saved Cloudflare permission covers garment advice/).waitFor();assert.equal(await consent.count(),0);await text.fill("Can we make a softer round neckline?");assert.ok(await send.isEnabled());}await section.getByLabel(/Use these saved preferences for this reply only/).check();assert.equal(await send.isEnabled(),false);await consent.check();await send.click();await section.getByText("A round neckline is a practical option.",{exact:false}).waitFor();assert.equal(requests,1);
   if(voiceSupported){assert.equal(await page.evaluate(()=>window.__spoken.length),1);await section.getByText("Your turn",{exact:true}).waitFor();}
   await text.fill("What fabric suits the neckline?");if(width===390)await consent.check();await section.getByLabel("Garment style").selectOption("womenswear");if(width===390){assert.equal(await send.isEnabled(),false);await consent.check();}else assert.ok(await send.isEnabled());await send.click();await page.waitForFunction(()=>document.querySelector("#stylist-message").value==="");assert.equal(requests,2);
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
   assert.equal(await page.getByRole("button",{name:"Menswear",exact:true}).getAttribute("aria-pressed"),"true");
   await section.getByText("Cotton poplin gives the neckline clean structure.",{exact:false}).waitFor();
   if(process.env.STYLE_CAPTURE_DIR)await section.screenshot({path:process.env.STYLE_CAPTURE_DIR+"/conversation-"+width+".png",style:'body *{visibility:hidden!important} section[aria-label="Talk to the stylist"],section[aria-label="Talk to the stylist"] *{visibility:visible!important}'});
   const originalScope=identityScope();await section.getByRole("button",{name:"End session"}).click();assert.equal(await section.getByText("A round neckline is a practical option.",{exact:false}).count(),0);assert.equal(await section.getByRole("button",{name:/Speak \(up to/}).count(),0);
   async function reopen(){await page.reload();if(phone)await page.getByRole("button",{name:"Workspace menu",exact:true}).click();await page.getByRole("button",{name:"Style assist",exact:true}).click();await page.getByRole("combobox",{name:"Choose a customer"}).click();await page.getByRole("option",{name:/Sample customer/}).click();await section.getByRole("button",{name:/Talk to your stylist/}).click();}
   activeIdentity={...user,id:"fixture-other-user"};await reopen();assert.equal(await section.getByLabel(/Use these saved preferences/).count(),0);const otherPanel=section.getByRole("region",{name:"Personalize your assistant"});await otherPanel.getByRole("button",{name:/Personalize your assistant/}).click();assert.equal(await otherPanel.getByText(/Currently remembered:/).count(),0);
   activeIdentity={...user,shopId:"fixture-other-studio",shop:{...user.shop,id:"fixture-other-studio",name:"Other studio"}};await reopen();assert.equal(await section.getByLabel(/Use these saved preferences/).count(),0);assert.ok(memories.has(originalScope));activeIdentity=user;await reopen();await section.getByLabel(/Use these saved preferences/).waitFor();await otherPanel.getByRole("button",{name:/Personalize your assistant/}).click();await otherPanel.getByRole("button",{name:"Turn off and delete my preferences"}).click();await otherPanel.getByRole("button",{name:/Off/}).waitFor();assert.equal(memories.has(originalScope),false);assert.equal(memoryWrites,2);assert.equal(await section.getByLabel(/Use these saved preferences/).count(),0);assert.equal(requests,2);
   console.log(width+"px: explicit voice start/end, consent, editable transcript, shared quota, account/studio isolation, preference clear, no external request passed");
  }finally{await page.close()}
 }
}finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
