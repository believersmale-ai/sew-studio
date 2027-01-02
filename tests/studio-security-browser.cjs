const { dismissSeasonalGreeting } = require("./fixture-dismiss-new-year.cjs");
// Actual app UI using only a loopback synthetic response fixture; no real users,
// providers, phone verification or secrets. Real database paths are exercised
// separately by studio-alternative-auth.test.cjs.
const assert=require("node:assert/strict"),{chromium}=require("playwright");
const {accountConsentFixture}=require("./fixture-account-consent.cjs");
const base=new URL(process.env.STUDIO_TEST_URL||"http://127.0.0.1:37987");
assert.equal(base.hostname,"127.0.0.1");
(async()=>{
 // Fresh Chromium process per viewport; no residual renderer from an earlier
 // case. This suite runs on a dedicated runner rather than after the voice tests.
 for(const width of [390,1440]){
  const browser=await chromium.launch({headless:true,executablePath:process.env.STUDIO_TEST_CHROMIUM,args:["--no-sandbox","--disable-dev-shm-usage","--disable-gpu"]});
  let context,page;
  try{
  context=await browser.newContext({viewport:{width,height:900},deviceScaleFactor:1,isMobile:width<768,hasTouch:width<768,serviceWorkers:"block",reducedMotion:"reduce"});
  page=await context.newPage();await dismissSeasonalGreeting(page);
  const user={id:"fixture-owner",role:"madam",fullName:"Example Owner",email:"owner@example.invalid",shopId:"fixture-studio",shop:{id:"fixture-studio",name:"Example Atelier",currency:"GHS",plan:"enterprise"}};
  let signedIn=false,phoneLogin=false,enrolled=false,pending=false,loginCount=0,securityReads=0;
  const errors=[];let stage="fixture setup",crashed=false;page.on("pageerror",error=>errors.push(error.message));page.on("crash",()=>{crashed=true;});
  const actions=[],keys=["dashboard","customers","messages","orders","board","fittings","tasks","style-assist","quote","payments","costing","projection","accra-runs","assets","contacts","asset-register","ready-to-wear","team","community","curriculum","webinars","progress","portfolio","certificate","settings","studio-sop","about-studio","staff-workspaces","profile"];
  const settings={studioName:"Example Atelier",currency:"GHS"};
  const fixtures={"/api/menu-settings":Object.fromEntries(keys.map(k=>[k,true])),"/api/role-access":{role:"madam",access:Object.fromEntries(keys.map(k=>[k,{view:true,edit:true}])),granted:[]},"/api/dashboard":{orders:[],payments:[],fittings:[],tasks:[],users:[],customers:[],settings,styleConcepts:[]},"/api/settings":settings,"/api/platform-settings":{},"/api/workspace/activities":{activities:[]},"/api/staff-workspaces":{studios:[],activeStudio:null},"/api/plan":{plan:"enterprise"},"/api/auth/account-consent":accountConsentFixture(user),"/api/auth/assistant-preferences":{available:false,memory:null,scope:"a".repeat(64)},"/api/studio-assistant/speech":{enabled:false,available:false,handsFree:false},"/api/studio-assistant/professional":{enabled:false,available:false},"/api/style-assist/status":{textReady:false,imageReady:false,conversationEnabled:false,plan:"enterprise",textRemaining:0,imageRemaining:0,period:"trial",imagePeriod:"trial",consentRequired:true}};
  await page.addInitScript(()=>{window.SpeechRecognition=undefined;if(window.speechSynthesis){window.speechSynthesis.getVoices=()=>[];window.speechSynthesis.speak=()=>{throw Error("Unexpected audio in security test")};window.speechSynthesis.cancel=()=>{};}});
  try{
   await page.route("**/*",async route=>{
    const req=route.request(),u=new URL(req.url());
    if(u.origin!==base.origin)return route.abort();
    if(u.pathname==="/api/auth/me")return route.fulfill({json:{user:signedIn?user:null}});
    if(u.pathname==="/api/auth/alternative")return route.fulfill({json:{google:false,passkeys:false,googleRegistration:false}});
    if(u.pathname==="/api/auth/studio-security"&&req.method()==="GET"){
     securityReads++;
     if(u.searchParams.get("manage")==="1")return route.fulfill({json:{enabled:enrolled,canEnroll:true,verifiedPhoneLastFour:null,phoneLoginEnabled:phoneLogin}});
     return route.fulfill({json:{phoneLogin,mfaPending:pending,recoveryOnly:false}});
    }
    if(u.pathname==="/api/auth/login"){
     const b=req.postDataJSON();loginCount++;
     assert.equal(b.phone,"+233200000000");assert.equal(b.password,"fixture-password");assert.equal(b.email,"");
     if(!b.mfaCode)return route.fulfill({status:428,json:{error:"Enter your authenticator or unused recovery code.",code:"mfa_required"}});
     assert.equal(b.mfaCode,"123456");signedIn=true;return route.fulfill({json:{user}});
    }
    if(u.pathname==="/api/auth/studio-security"&&req.method()==="POST"){
     const b=req.postDataJSON();actions.push(b.action);assert.equal(b.password,"fixture-password");
     if(b.action==="begin")return route.fulfill({json:{secret:"SYNTHETICFIXTUREKEY"}});
     if(b.action==="confirm"){assert.equal(b.code,"123456");enrolled=true;return route.fulfill({json:{recoveryCodes:["fixture-code-one","fixture-code-two"]}});}
     return route.abort();
    }
    if(u.pathname==="/api/auth/studio-security/complete"){
     assert.equal(req.postDataJSON().code,"654321");assert.equal(pending,true);signedIn=true;pending=false;return route.fulfill({json:{ok:true}});
    }
    if(u.pathname==="/api/auth/studio-activity")return route.fulfill({json:{ok:true}});
    if(!["GET","HEAD"].includes(req.method()))return route.abort();
    if(u.pathname.startsWith("/api/"))return route.fulfill({json:fixtures[u.pathname]??[]});
    return route.continue();
   });
   stage="default-off sign-in";
   const entry=base.origin+"/app?activation=signin";
   const login=page.locator("#panel-login");
   await page.goto(entry);await login.waitFor();await page.waitForFunction(()=>document.querySelector("#email")!==null);
   for(let attempt=0;securityReads<1&&attempt<100;attempt++)await page.waitForTimeout(30);assert.ok(securityReads>0);
   assert.equal(await login.getByRole("button",{name:"Phone number"}).count(),0);
   assert.equal(await login.getByLabel("Authenticator or recovery code").count(),0);
   stage="verified phone + password";
   phoneLogin=true;await page.reload();await login.getByRole("button",{name:"Phone number"}).click();
   await login.getByLabel("Verified phone number").fill("+233200000000");
   await login.getByLabel("Password",{exact:true}).fill("fixture-password");await login.getByRole("button",{name:"Sign in",exact:true}).click();
   const code=login.getByLabel("Authenticator or recovery code");await code.waitFor();
   assert.equal(loginCount,1);assert.equal(signedIn,false);assert.equal(await page.locator("[data-studio-view]").count(),0);
   stage="second factor";
   await code.fill("123456");await login.getByRole("button",{name:"Sign in",exact:true}).click();await page.locator("[data-studio-view=dashboard]").waitFor();
   assert.equal(loginCount,2);
   stage="profile security settings";
   await page.getByRole("button",{name:"Account menu",exact:true}).click();
   await page.getByRole("menuitem",{name:"My profile"}).click();
   await page.getByRole("heading",{name:"Two-step verification",exact:true}).waitFor();
   const section=page.getByRole("region",{name:"Two-step verification"});
   stage="authenticator enrolment and recovery codes";
   await section.getByRole("button",{name:"Set up"}).click();
   await section.getByLabel("Confirm current password").fill("fixture-password");await section.getByRole("button",{name:"Continue"}).click();
   await section.getByText("SYNTHETICFIXTUREKEY").waitFor();
   await section.getByLabel("Confirm current password").fill("fixture-password");await section.getByLabel("Six-digit authenticator code").fill("123456");await section.getByRole("button",{name:"Enable"}).click();
   await section.getByText("fixture-code-one").waitFor();assert.deepEqual(actions,["begin","confirm"]);
   await section.getByRole("button",{name:"I’ve saved them"}).click();assert.equal(await section.getByText("fixture-code-one").count(),0);
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
   stage="limited sign-in continuation";
   signedIn=false;pending=true;
   await page.goto(base.origin+"/app?signin=mfa-required");await page.getByRole("heading",{name:"Verify it’s you"}).waitFor();
   assert.equal(await page.locator("[data-studio-view]").count(),0);
   await page.getByLabel("Verification code").fill("654321");await page.getByRole("button",{name:"Verify and sign in"}).click();
   await page.locator("[data-studio-view=dashboard]").waitFor();assert.equal(pending,false);assert.deepEqual(errors,[]);
   console.log(width+"px: default-off phone gate, MFA challenge, profile setup/recovery codes and limited sign-in continuation passed");
  }catch(error){
   // A renderer crash must not replace the original failing assertion or action.
   const body=crashed||page.isClosed()?"<renderer unavailable>":await page.locator("body").innerText({timeout:1000}).then(v=>v.slice(0,1300),()=>"<renderer unavailable>");
   console.error("Synthetic security UI state",{width,stage,crashed,loginCount,signedIn,pending,actions,errors,body});
   throw error;
  }
  }finally{
   if(context)await context.close().catch(()=>{});
   await browser.close();
  }
 }
})().catch(e=>{console.error(e);process.exitCode=1});
