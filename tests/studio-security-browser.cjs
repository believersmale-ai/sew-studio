// Actual app UI using only a loopback synthetic response fixture; no real users,
// providers, phone verification or secrets. Real database paths are exercised
// separately by studio-alternative-auth.test.cjs.
const assert=require("node:assert/strict"),{chromium}=require("playwright");
const base=new URL(process.env.STUDIO_TEST_URL||"http://127.0.0.1:37987");
assert.equal(base.hostname,"127.0.0.1");
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.STUDIO_TEST_CHROMIUM,args:["--no-sandbox","--disable-dev-shm-usage"]});
 try{for(const width of [390,1440]){
  const page=await browser.newPage({viewport:{width,height:900},isMobile:width<768,hasTouch:width<768,serviceWorkers:"block",reducedMotion:"reduce"});
  const user={id:"fixture-owner",role:"madam",fullName:"Example Owner",email:"owner@example.invalid",shopId:"fixture-studio",shop:{id:"fixture-studio",name:"Example Atelier",currency:"GHS",plan:"enterprise"}};
  let signedIn=false,phoneLogin=false,enrolled=false,pending=false,loginCount=0,securityReads=0;
  const errors=[];page.on("pageerror",error=>errors.push(error.message));
  const actions=[],keys=["dashboard","customers","orders","board","fittings","profile","settings"];
  const settings={studioName:"Example Atelier",currency:"GHS"};
  const fixtures={"/api/menu-settings":Object.fromEntries(keys.map(k=>[k,true])),"/api/role-access":{role:"madam",access:Object.fromEntries(keys.map(k=>[k,{view:true,edit:true}]))},"/api/dashboard":{orders:[],payments:[],fittings:[],tasks:[],users:[],customers:[],settings},"/api/settings":settings,"/api/platform-settings":{},"/api/plan":{plan:"enterprise"}};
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
   const entry=base.origin+"/app?activation=signin";
   const login=page.locator("#panel-login");
   await page.goto(entry);await login.waitFor();await page.waitForFunction(()=>document.querySelector("#email")!==null);
   for(let attempt=0;securityReads<1&&attempt<100;attempt++)await page.waitForTimeout(30);assert.ok(securityReads>0);
   assert.equal(await login.getByRole("button",{name:"Phone number"}).count(),0);
   assert.equal(await login.getByLabel("Authenticator or recovery code").count(),0);
   phoneLogin=true;await page.reload();await login.getByRole("button",{name:"Phone number"}).click();
   await login.getByLabel("Verified phone number").fill("+233200000000");
   await login.getByLabel("Password",{exact:true}).fill("fixture-password");await login.getByRole("button",{name:"Sign in",exact:true}).click();
   const code=login.getByLabel("Authenticator or recovery code");await code.waitFor();
   assert.equal(loginCount,1);assert.equal(signedIn,false);assert.equal(await page.locator("[data-studio-view]").count(),0);
   await code.fill("123456");await login.getByRole("button",{name:"Sign in",exact:true}).click();await page.locator("[data-studio-view=dashboard]").waitFor();
   assert.equal(loginCount,2);
   await page.getByRole("button",{name:"Account menu",exact:true}).click();
   await page.getByRole("menuitem",{name:"My profile"}).click();
   await page.getByRole("heading",{name:"Two-step verification",exact:true}).waitFor();
   const section=page.getByRole("region",{name:"Two-step verification"});
   await section.getByRole("button",{name:"Set up"}).click();
   await section.getByLabel("Confirm current password").fill("fixture-password");await section.getByRole("button",{name:"Continue"}).click();
   await section.getByText("SYNTHETICFIXTUREKEY").waitFor();
   await section.getByLabel("Confirm current password").fill("fixture-password");await section.getByLabel("Six-digit authenticator code").fill("123456");await section.getByRole("button",{name:"Enable"}).click();
   await section.getByText("fixture-code-one").waitFor();assert.deepEqual(actions,["begin","confirm"]);
   await section.getByRole("button",{name:"I’ve saved them"}).click();assert.equal(await section.getByText("fixture-code-one").count(),0);
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
   signedIn=false;pending=true;
   await page.goto(base.origin+"/app?signin=mfa-required");await page.getByRole("heading",{name:"Verify it’s you"}).waitFor();
   assert.equal(await page.locator("[data-studio-view]").count(),0);
   await page.getByLabel("Verification code").fill("654321");await page.getByRole("button",{name:"Verify and sign in"}).click();
   await page.locator("[data-studio-view=dashboard]").waitFor();assert.equal(pending,false);assert.deepEqual(errors,[]);
   console.log(width+"px: default-off phone gate, MFA challenge, profile setup/recovery codes and limited sign-in continuation passed");
  }catch(error){console.error("Synthetic security UI state", {width,loginCount,signedIn,pending,actions,errors,body:(await page.locator("body").innerText()).slice(0,1300)});throw error;}finally{await page.close();}
 }}finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
