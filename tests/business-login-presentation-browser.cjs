const assert=require("node:assert/strict"),{chromium}=require("playwright"),path=require("node:path"),fs=require("node:fs");
const base=new URL(process.env.BUSINESS_TEST_BASE??"http://127.0.0.1:34971/");
assert.equal(base.hostname,"127.0.0.1");
const capture=process.env.CEO_LOGIN_CAPTURE_DIR;
const widths=[320,390,768,1440];
const invitation="A".repeat(43),email="fictional-ceo@example.invalid",password="Fictional-business-only-password!";
const fixtureData={displayName:"Fictional leader",reportingPeriod:"2026-12",studios:{total:0,active:0,current_trials:0,assigned_paid:0},recordedRevenue:[],academy:{courses:0,learners:null,completed:null,lessons:0,certificates:null},proposals:[],compliance:{registration:"Fixture",legalReview:"Fixture",operations:"Fixture"}};
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_HEADLESS,args:["--no-sandbox","--disable-dev-shm-usage"]});
 try{
  for(const width of widths){
   const context=await browser.newContext({viewport:{width,height:width===320?740:width===390?844:width===768?1024:900},deviceScaleFactor:1,reducedMotion:"reduce",serviceWorkers:"block"});
   const page=await context.newPage();page.setDefaultTimeout(25000);const errors=[],requests=[];let signedIn=false;
   page.on("pageerror",e=>errors.push(e.message));
   await page.route("**/*",async route=>{
    const r=route.request(),url=new URL(r.url());if(url.origin!==base.origin)return route.abort();
    if(url.pathname==="/api/business/overview")return route.fulfill({json:signedIn?fixtureData:{error:"Unauthorized"},status:signedIn?200:401});
    if(url.pathname==="/api/business/auth"){
     const body=r.postDataJSON();requests.push(body);
     if(body.action==="activate-independent-start")return route.fulfill({json:{enrollmentRequired:true,setupToken:"synthetic-token",authenticatorSecret:"JBSWY3DPEHPK3PXP"}});
     if(body.action==="activate-independent-complete"){signedIn=true;return route.fulfill({json:{recoveryCodes:Array.from({length:8},(_,i)=>"FIXTURE-CODE-"+(i+1))}});}
     if(body.action==="login"||body.action==="activate")return route.fulfill({json:{error:"Additional verification"},status:428});
     return route.fulfill({json:{error:"Fixture request not supported"},status:400});
    }
    if(url.pathname.startsWith("/api/"))return route.abort();
    return route.continue();
   });
   async function check(state){
    await page.evaluate(()=>document.fonts.ready);
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),width+" "+state+" no overflow");
    const logo=page.getByRole("img",{name:"Sewsiness",exact:true});await logo.waitFor();assert.ok(await logo.evaluate(x=>x.complete&&x.naturalWidth>0));
    const form=page.locator(".bm-form form");assert.ok(await form.evaluate(el=>el.getBoundingClientRect().width>0));
    for(const btn of await page.locator(".bm-login button").all()){if(await btn.isVisible()){const b=await btn.boundingBox();assert.ok(b.height>=44&&b.width>=44,width+" "+state+" touch target");}}
    for(const field of await page.locator(".bm-login input:not([type=checkbox])").all()){if(await field.isVisible()){const b=await field.boundingBox();assert.ok(b.height>=44&&b.width>=44,width+" "+state+" input target");}}
    if(capture){fs.mkdirSync(capture,{recursive:true});await page.screenshot({path:path.join(capture,width+"-"+state+".png"),fullPage:true,animations:"disabled"});}
   }
   await page.goto(new URL("management",base).href);
   await page.getByRole("heading",{name:"Welcome back.",exact:true}).waitFor();
   await check("signin");
   const emailField=page.getByLabel("Email address");await page.keyboard.press("Tab");await emailField.focus();const focus=await emailField.evaluate(el=>({active:el===document.activeElement,visible:el.matches(":focus-visible"),outline:getComputedStyle(el).outlineStyle,shadow:getComputedStyle(el).boxShadow}));assert.ok(focus.active&&focus.visible&&(focus.outline!=="none"||focus.shadow!=="none"),JSON.stringify(focus));
   await emailField.fill(email);await page.getByLabel("Password",{exact:true}).fill(password);
   await page.getByRole("button",{name:"Sign in to management"}).click();await page.getByRole("heading",{name:"Verify your sign-in."}).waitFor();
   assert.equal(requests.at(-1).action,"login");assert.equal(requests.at(-1).email,email);
   await check("signin-mfa");
   await page.goto("about:blank");await page.goto(new URL("management#invite="+invitation,base).href);
   await page.getByRole("heading",{name:"Activate your access."}).waitFor();assert.ok(!page.url().includes(invitation));
   assert.equal(await page.getByLabel("One-time invitation code").inputValue(),invitation);
   await check("linked-activation");
   await page.getByLabel("Email address").fill(email);await page.getByLabel("Password",{exact:true}).fill(password);
   await page.getByRole("button",{name:"Continue securely"}).click();await page.getByRole("heading",{name:"Verify your sign-in."}).waitFor();
   assert.equal(requests.at(-1).action,"activate");assert.equal(requests.at(-1).invitation,invitation);
   await check("linked-mfa");
   await page.getByRole("button",{name:"Back to sign in"}).click();await page.getByRole("heading",{name:"Welcome back."}).waitFor();
   await page.getByRole("button",{name:"Activate an approved invitation"}).click();
   await page.getByLabel("One-time invitation code").fill(invitation);
   await page.getByLabel("First-time separate business login").check();
   await page.getByLabel("Email address").fill(email);await page.getByLabel("Choose new password (14+ characters)").fill(password);await page.getByLabel("Confirm new password").fill("Different-fictional-password!");
   const prior=requests.length;await page.getByRole("button",{name:"Continue securely"}).click();await page.getByRole("alert").getByText("Passwords do not match.").waitFor();assert.equal(requests.length,prior);
   await page.getByLabel("Confirm new password").fill(password);
   await check("independent-activation");
   await page.getByRole("button",{name:"Continue securely"}).click();await page.getByRole("heading",{name:"Set up your authenticator."}).waitFor();
   assert.equal(requests.at(-1).action,"activate-independent-start");assert.equal(requests.at(-1).invitation,invitation);
   assert.equal(await page.getByLabel("Choose new password (14+ characters)").count(),0);
   await check("authenticator-setup");
   await page.getByLabel("Authenticator code").fill("123456");await page.getByRole("button",{name:"Continue securely"}).click();
   await page.getByRole("heading",{name:"Save your one-use recovery codes"}).waitFor();assert.equal(requests.at(-1).action,"activate-independent-complete");
   assert.equal(await page.locator(".bm-codes code").count(),8);assert.deepEqual(errors,[]);
   await context.close();console.log(width+"px sign-in, linked/independent activation, MFA/setup and recovery-code fixture passed");
  }
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
