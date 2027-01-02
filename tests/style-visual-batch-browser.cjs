const { dismissSeasonalGreeting } = require("./fixture-dismiss-new-year.cjs");
const assert=require("node:assert/strict");
const {chromium}=require("playwright");
const {accountConsentFixture}=require("./fixture-account-consent.cjs");

const base=new URL(process.env.STUDIO_TEST_URL||"http://127.0.0.1:3373");
assert.equal(base.hostname,"127.0.0.1");
const revision="11111111-1111-4111-8111-111111111111";
const concepts=[
 {conceptName:"Classic tailored kaftan",silhouette:"Straight tailored",fabric:"Cotton",colour:"Burgundy",neckline:"Round",sleeveStyle:"Long",length:"Knee",embellishment:"Gold trim"},
 {conceptName:"Modern relaxed kaftan",silhouette:"Relaxed",fabric:"Linen",colour:"Cream",neckline:"V-neck",sleeveStyle:"Three-quarter",length:"Hip",embellishment:"Contrast stitching"},
 {conceptName:"Embroidered tunic",silhouette:"A-line",fabric:"Cotton",colour:"Gold",neckline:"Standing collar",sleeveStyle:"Short",length:"Knee",embellishment:"Minimal embroidery"},
].map(c=>({...c,whyThisMayWork:"A practical design starting point.",fitConsiderations:"Confirm the fit separately."}));
const shapes=[
 '<path d="M90 45 L55 58 L25 97 L50 112 L74 85 L70 263 L150 263 L145 85 L169 112 L195 97 L165 58 L130 45 L110 66Z" fill="#800020" stroke="#B68C4C" stroke-width="4"/><path d="M110 67V225 M102 90H118" fill="none" stroke="#B68C4C" stroke-width="4"/>',
 '<path d="M89 40 L61 50 L31 92 L58 110 L75 83 L64 238 L156 238 L146 83 L163 110 L190 92 L159 50 L130 40 L110 71Z" fill="#E7D3B1" stroke="#887147" stroke-width="3"/><path d="M110 71V210 M79 122H95" fill="none" stroke="#887147" stroke-width="3"/>',
 '<path d="M91 41L63 51L37 85L58 102L73 81L61 255L159 255L147 81L163 102L184 85L157 51L129 41L129 57L91 57Z" fill="#BB904D" stroke="#800020" stroke-width="3"/><path d="M110 58V222 M93 82L110 90L127 82" fill="none" stroke="#800020" stroke-width="4"/>',
];
const image=(i)=>"data:image/svg+xml,"+encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="220" height="320" viewBox="0 0 220 320"><rect width="220" height="320" fill="#FCF8F4"/>'+shapes[i]+'</svg>');
const delay=ms=>new Promise(resolve=>setTimeout(resolve,ms));

(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.STUDIO_TEST_CHROMIUM,args:["--no-sandbox","--disable-dev-shm-usage"]});
 try{
  for(const scenario of [
   {name:"three",remaining:12,width:1440,expected:3},
   {name:"mobile-three",remaining:12,width:390,expected:3},
   {name:"two",remaining:12,shared:2,width:390,expected:2},
   {name:"one",remaining:12,shared:1,width:320,expected:1},
   {name:"last-credit",remaining:1,width:390,expected:3,noText:true},
   {name:"zero",remaining:0,width:390,expected:0},
   {name:"only-text-consent",remaining:12,width:390,expected:0,textOnly:true},
   {name:"manual-design",remaining:12,width:390,expected:3,manual:true},
   {name:"manual-revision-changed",remaining:12,width:390,expected:1,manual:true,change:true},
   {name:"failure",remaining:12,width:390,expected:1,fail:true},
   {name:"revoked",remaining:12,width:390,expected:1,revoke:true},
   {name:"shared-limit",remaining:12,width:390,expected:1,cap:true},
   {name:"stop",remaining:12,width:390,expected:1,cancel:true},
  ]){
   const {width}=scenario,phone=width<768;
   const page=await browser.newPage({viewport:{width,height:phone?820:950},deviceScaleFactor:1,isMobile:phone,hasTouch:phone,reducedMotion:"reduce",serviceWorkers:"block"});await dismissSeasonalGreeting(page);
   try{
    const user={id:"batch-owner",role:"madam",fullName:"Example owner",email:"owner@example.invalid",shopId:"batch-studio",shop:{id:"batch-studio",name:"Example Atelier",currency:"GHS",plan:"trial",trial_started_at:"2026-12-01T00:00:00Z",trial_ends_at:"2027-03-01T00:00:00Z"}};
    const customer={id:"batch-customer",name:"Sample customer",phone:"",email:""};
    const keys=["dashboard","orders","payments","customers","board","fittings","tasks","team","settings","costing","quote","style-assist","messages","projection","assets","contacts","asset-register","accra-runs","community","curriculum","webinars","progress","portfolio","certificate"];
    const settings={currency:"GHS",studioName:"Example Atelier"};
    const fixtures={"/api/auth/me":{user},"/api/menu-settings":Object.fromEntries(keys.map(k=>[k,true])),"/api/role-access":{role:"madam",access:Object.fromEntries(keys.map(k=>[k,{view:true,edit:true}]))},"/api/dashboard":{orders:[],payments:[],fittings:[],tasks:[],users:[],customers:[customer],settings,styleConcepts:[]},"/api/settings":settings,"/api/platform-settings":{},"/api/orders":[],"/api/customers":[customer],"/api/customers/batch-customer":{customer,orders:[],measurements:[],feedback:[],styleConcepts:[]},"/api/plan":{plan:"trial",trial_started_at:"2026-12-01T00:00:00Z",trial_ends_at:"2027-03-01T00:00:00Z"}};
    let remaining=scenario.remaining,sharedImages=scenario.shared??30,standaloneText=scenario.noText?0:12,textCount=0,sketchCount=0,successful=0,revoked=false,revisionChanged=false,inFlight=0,maxInFlight=0,unexpected=0,releaseFirst,batchReserved=null;
    let firstStarted;const firstStartedPromise=new Promise(resolve=>firstStarted=resolve);
    const viewStatus=()=>({plan:"trial",textProvider:"cloudflare",imageProvider:"cloudflare",period:"entire trial",imagePeriod:"trial month 1 of 3",textReady:true,imageReady:true,textRemaining:standaloneText,imageRemaining:Math.min(remaining,sharedImages),visualBatchRemaining:remaining,visualBatchImagesPerRequest:remaining?Math.min(3,sharedImages):0,conversationEnabled:false,consentRequired:revoked});
    await page.route("**/*",async route=>{
     const req=route.request(),url=new URL(req.url());
     if(url.origin!==base.origin)return route.abort();
     if(url.pathname==="/api/auth/account-consent"){assert.equal(req.method(),"GET");return route.fulfill({json:accountConsentFixture(user,{adult:!revoked,standing:true,design:!scenario.textOnly&&!scenario.manual,revision:revoked||revisionChanged?"22222222-2222-4222-8222-222222222222":revision})});}
     if(url.pathname==="/api/style-assist/status"){
      assert.equal(req.method(),"GET");
      // The completion message can render before the independent allowance
      // refresh returns; exercise a slow response rather than assuming CI timing.
      if(remaining<scenario.remaining)await delay(300);
      return route.fulfill({json:viewStatus()});
     }
     if(url.pathname==="/api/style-assist/generate"){
      textCount++;const data=req.postDataJSON();
      assert.equal(data.mode,"ai");assert.equal(data.consent,true);assert.equal(req.headers()["x-sewsiness-standing-revision"],revision);
      assert.equal(data.customerId,customer.id);assert.equal(data.request.garmentType,"Kaftan");assert.equal(data.request.garmentAudience,"menswear");
      assert.ok(!Object.keys(data.request).some(k=>["name","measurements","phone","email"].includes(k)));
      if(data.visualBatch){
        assert.equal(batchReserved,null);assert.ok(remaining>0);assert.equal(data.visualBatch.designConsent,true);
        assert.equal(req.headers()["x-sewsiness-design-revision"],scenario.manual?undefined:revision);
        assert.match(data.visualBatch.id,/^[a-f0-9-]{36}$/);assert.equal(data.visualBatch.maxImages,Math.min(3,sharedImages));
        remaining--;batchReserved=data.visualBatch.id;
        return route.fulfill({json:{source:"ai",dataConfidence:"Good",confidenceNote:"Review fit.",concepts,visualBatch:{id:batchReserved,imageIndices:Array.from({length:data.visualBatch.maxImages},(_,i)=>i)}}});
      }
      standaloneText--;
      return route.fulfill({json:{source:"ai",dataConfidence:"Good",confidenceNote:"Review fit.",concepts}});
     }
     if(url.pathname==="/api/style-assist/visualize"){
      const data=req.postDataJSON(),index=sketchCount++;
      assert.equal(data.consent,true);assert.equal(req.headers()["x-sewsiness-standing-revision"],scenario.manual?undefined:revision);
      assert.equal(data.concept.conceptName,concepts[index].conceptName);assert.equal(data.concept.garmentType,"Kaftan");assert.equal(data.concept.garmentAudience,"menswear");
      assert.ok(!("customerId" in data));assert.ok(!("measurements" in data.concept));
      assert.deepEqual(data.batch,{id:batchReserved,index});assert.ok(index<3);
      if(sharedImages===0)return route.fulfill({status:429,json:{error:"Shared AI image capacity is used."}});
      sharedImages--;inFlight++;maxInFlight=Math.max(maxInFlight,inFlight);
      if(scenario.cancel&&index===0){const gate=new Promise(resolve=>releaseFirst=resolve);firstStarted();await gate;}else{await delay(120);}
      inFlight--;
      if(scenario.fail&&index===1)return route.fulfill({status:503,json:{error:"The image provider did not respond."}});
      successful++;
      if(scenario.revoke&&index===0)revoked=true;
      if(scenario.change&&index===0)revisionChanged=true;
      if(scenario.cap&&index===0)sharedImages=0;
      return route.fulfill({json:{imageUrl:image(index)}});
     }
     if(!["GET","HEAD"].includes(req.method())){if(!["/api/auth/studio-activity","/api/studio-release"].includes(url.pathname))unexpected++;return route.abort();}
     if(!url.pathname.startsWith("/api/"))return route.continue();return route.fulfill({json:fixtures[url.pathname]??[]});
    });
    await page.goto(new URL("/app",base).href);
    if(phone)await page.getByRole("button",{name:"Workspace menu",exact:true}).click();
    await page.getByRole("button",{name:"Style assist",exact:true}).click();
    await page.getByRole("combobox",{name:"Choose a customer"}).click();
    await page.getByRole("option",{name:/Sample customer/}).click();
    await page.getByRole("button",{name:"Menswear",exact:true}).click();
    await page.getByRole("button",{name:"Use Kaftan",exact:true}).click();
    await page.getByText(/Your saved Cloudflare permission covers/).waitFor();
    const target=scenario.remaining?Math.min(3,scenario.shared??30):0,batch=page.getByRole("button",{name:`Generate ${target} visual design${target===1?"":"s"}`,exact:true});
    const text=page.getByRole("button",{name:"Generate AI concepts",exact:true});
    assert.equal(textCount,0);assert.equal(sketchCount,0);
    if(scenario.manual){
      assert.equal(await batch.isEnabled(),false);
      await page.getByLabel(/I have permission to send the non-identifying garment description/).check();
    }
    if(!target||scenario.textOnly){
      if(!target)assert.equal(await batch.count(),0);else assert.equal(await batch.isEnabled(),false);
      await text.click();await page.getByRole("heading",{name:concepts[0].conceptName,exact:true}).waitFor();
      assert.equal(textCount,1);assert.equal(sketchCount,0);assert.equal(remaining,scenario.remaining);
    }else{
      assert.ok(await batch.isEnabled());assert.ok(await page.getByText(`One click uses 1 visual batch, including ideas and up to ${target} sketch${target===1?"":"es"}.`,{exact:false}).isVisible());
      if(process.env.STYLE_CAPTURE_DIR&&(scenario.name==="three"||scenario.name==="mobile-three")){
        await batch.evaluate(el=>el.scrollIntoView({block:"center"}));
        await page.screenshot({path:process.env.STYLE_CAPTURE_DIR+"/"+scenario.name+"-batch-action.png"});
      }
      await batch.click();
      if(scenario.cancel){
        await firstStartedPromise;
        await page.getByRole("button",{name:"Stop after current request",exact:true}).click();
        releaseFirst();
      }
      const result=page.getByText(`${scenario.expected} of ${target} sketches ready.`,{exact:false});
      await result.waitFor();
      assert.equal(textCount,1);assert.equal(successful,scenario.expected);
      assert.equal(sketchCount,scenario.fail||scenario.cap?2:scenario.expected);
      assert.equal(maxInFlight,1);
      assert.equal(remaining,scenario.remaining-1,"one batch credit used regardless of images");
      assert.equal(standaloneText,scenario.noText?0:12,"standalone text remains separate");
      // The independent server refresh is asynchronous, unlike the completed-sketch message.
      const allowance=page.getByText("AI allowance",{exact:true}).locator("..");
      const refreshed=allowance.getByText(`${remaining} visual batches`,{exact:true});
      await refreshed.waitFor({state:"visible",timeout:5000});
      assert.ok(await refreshed.isVisible());
      assert.equal(await allowance.getByText(`${scenario.remaining} visual batches`,{exact:true}).count(),0);
      for(const c of concepts)await page.getByRole("heading",{name:c.conceptName,exact:true}).waitFor();
      assert.equal(await page.getByAltText(/^Preview of/).count(),scenario.expected);
      if(scenario.fail)assert.ok(await page.getByText(/No automatic retry was made/).isVisible());
      if(scenario.cancel)assert.ok(await page.getByText(/Stopped after the current request/).isVisible());
      if(process.env.STYLE_CAPTURE_DIR&&(scenario.name==="three"||scenario.name==="mobile-three")){
        await page.getByRole("heading",{name:"Your visual designs",exact:true}).evaluate(el=>el.parentElement.scrollIntoView({block:"center"}));
        await page.waitForFunction(()=>Array.from(document.images).filter(i=>i.alt.startsWith("Preview of")).every(i=>i.complete));
        // Let the success toast dismiss so the actual gallery is unobscured.
        await page.waitForTimeout(4200);
        await page.screenshot({path:process.env.STYLE_CAPTURE_DIR+"/"+scenario.name+"-batch-result.png"});
      }
    }
    assert.equal(unexpected,0);
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
    console.log(scenario.name+": "+textCount+" text, "+sketchCount+" sketch attempts, "+successful+" visuals");
   }finally{await page.close();}
  }
 }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
