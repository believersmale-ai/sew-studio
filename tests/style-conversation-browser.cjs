const assert = require("node:assert/strict");
const {chromium}=require("playwright");
const base=new URL(process.env.STUDIO_TEST_URL||"http://127.0.0.1:3268");
assert.equal(base.hostname,"127.0.0.1");
const before=process.env.STYLE_BASELINE==="1";
(async()=>{
const browser=await chromium.launch({headless:true,executablePath:process.env.STUDIO_TEST_CHROMIUM,args:["--no-sandbox"]});
try{
 for(const [width,height] of [[390,780],[1440,900]]){
  const phone=width<768;
  const page=await browser.newPage({viewport:{width,height},deviceScaleFactor:2,isMobile:phone,hasTouch:phone,reducedMotion:"reduce",serviceWorkers:"block"});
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
   const fixtures={"/api/auth/me":{user},"/api/menu-settings":enabled,"/api/role-access":{role:"madam",access},"/api/dashboard":{orders:[order,second,missing],payments:[],fittings:[],tasks:[],users:[],customers:[customer],settings,styleConcepts:[]},"/api/settings":settings,"/api/platform-settings":{},"/api/orders":[order,second,missing],"/api/customers":[customer],"/api/customers/fixture-customer":{customer,orders:[order],measurements:[{id:"fixture-measurement",dateTaken:"2026-12-20",unit:"in",bust:36,waist:30,hip:39}],feedback:[],styleConcepts:[]},"/api/style-assist/status":{plan:"trial",textProvider:"cloudflare",imageProvider:"cloudflare",period:"entire trial",imagePeriod:"trial month 1 of 3",textReady:true,imageReady:true,textRemaining:9,imageRemaining:3},"/api/plan":{plan:"enterprise"}};
   let requests=0,remaining=9;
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
     window.speechSynthesis.speak=(msg)=>window.__spoken.push(msg.text);
     window.speechSynthesis.cancel=()=>{};
     window.SpeechSynthesisUtterance=class {constructor(text){this.text=text;}}
   },{voiceSupported});
   await page.route("**/*",async route=>{
     const req=route.request(),url=new URL(req.url());
     if(url.origin!==base.origin)return route.abort();
     if(url.pathname==="/api/style-assist/conversation"){
       if(req.method()==="GET")return route.fulfill({json:{enabled:true,textRemaining:remaining}});
       const data=req.postDataJSON();assert.equal(data.customerId,"fixture-customer");assert.equal(data.consent,true);assert.equal(data.turns.length,requests===0?1:3);assert.equal(data.garmentAudience,requests===0?"menswear":"womenswear");assert.doesNotMatch(JSON.stringify(data.turns),/fixture|Sample customer|measurement/);requests++;remaining--;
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
     if(voiceSupported){await page.evaluate(()=>window.__speechTranscript="show overdue orders");await nav.getByLabel(/Use the microphone locally/).check();await nav.getByRole("button",{name:"Speak",exact:true}).click();await page.waitForFunction(()=>document.querySelector("#studio-assistant-command").value==="show overdue orders");assert.equal(await page.evaluate(()=>window.__speechStarted),1);await page.evaluate(()=>{window.__speechStarted=0;window.__speechTranscript=undefined;});}else await command.fill("show overdue orders");await review.click();await nav.getByRole("button",{name:"Open page"}).waitFor();
     if(process.env.STYLE_CAPTURE_DIR)await nav.screenshot({path:process.env.STYLE_CAPTURE_DIR+"/studio-command-"+width+".png"});
     await nav.getByRole("button",{name:"Open page"}).click();await page.evaluate(()=>window.__spoken=[]);await page.getByRole("heading",{name:"Orders",exact:true}).first().waitFor();
     assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
   }
   if(phone) {await page.getByRole("button",{name:"Workspace menu",exact:true}).click();}
   await page.getByRole("button",{name:"Style assist",exact:true}).click();
   await page.getByRole("combobox",{name:"Choose a customer"}).click();
   await page.getByRole("option",{name:/Sample customer/}).click();
   const section=page.getByRole("region",{name:"Talk to the stylist"});
   await section.waitFor();await section.getByRole("button",{name:/Talk to your stylist/}).click();
   const send=section.getByRole("button",{name:"Send to stylist"}),text=section.getByRole("textbox",{name:"Your garment-only message"}),consent=section.getByLabel(/I reviewed the text/);
   assert.equal(await send.isEnabled(),false);
   await section.getByLabel("Garment style").selectOption("menswear");
   if(voiceSupported){
     const mic=section.getByRole("button",{name:/Speak/});await mic.waitFor();assert.equal(await mic.isEnabled(),false);await section.getByLabel(/Allow short microphone/).check();await mic.click();await page.waitForFunction(()=>document.querySelector("#stylist-message").value.includes("round neckline"));assert.equal(await page.evaluate(()=>window.__speechStarted),1);assert.equal(requests,0);await section.getByLabel(/Read replies aloud/).check();
   }else{await section.getByText(/Local speech recognition is not supported/).waitFor();await text.fill("Can we make a round neckline?");}
   assert.equal(await send.isEnabled(),false);await consent.check();await text.fill("Can we make a softer round neckline?");assert.equal(await send.isEnabled(),false);await consent.check();await send.click();await section.getByText("A round neckline is a practical option.",{exact:false}).waitFor();assert.equal(requests,1);
   if(voiceSupported)assert.equal(await page.evaluate(()=>window.__spoken.length),1);
   await text.fill("What fabric suits the neckline?");await consent.check();await section.getByLabel("Garment style").selectOption("womenswear");assert.equal(await send.isEnabled(),false);await consent.check();await send.click();await page.waitForFunction(()=>document.querySelector("#stylist-message").value==="");assert.equal(requests,2);
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
   await section.getByText("Cotton poplin gives the neckline clean structure.",{exact:false}).waitFor();
   if(process.env.STYLE_CAPTURE_DIR)await section.screenshot({path:process.env.STYLE_CAPTURE_DIR+"/conversation-"+width+".png",style:"[data-workspace-header],[data-workspace-bottom-nav],nextjs-portal{visibility:hidden!important}"});
   await section.getByRole("button",{name:"Clear conversation"}).click();assert.equal(await section.getByText("A round neckline is a practical option.",{exact:false}).count(),0);
   console.log(width+"px: safe editable transcript/typed conversation, shared allowance, no external request passed");
  }finally{await page.close()}
 }
}finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
