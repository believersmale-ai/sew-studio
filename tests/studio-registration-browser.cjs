const { dismissSeasonalGreeting } = require("./fixture-dismiss-new-year.cjs");
const assert=require("node:assert/strict"), {chromium}=require("playwright");
const base=new URL(process.env.STUDIO_TEST_URL||"http://127.0.0.1:3298");
assert.equal(base.hostname,"127.0.0.1");
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.STUDIO_TEST_CHROMIUM,args:["--no-sandbox","--disable-dev-shm-usage"]});
 try{
  for(const [width,height] of [[390,820],[1280,900]]){
   const page=await browser.newPage({viewport:{width,height},isMobile:width<768,hasTouch:width<768,reducedMotion:"reduce",serviceWorkers:"block"});await dismissSeasonalGreeting(page);
   page.setDefaultTimeout(45000);
   let registrations=0;
   try {
    await page.route("**/*",async route=>{
      const req=route.request(),url=new URL(req.url());
      if(url.origin!==base.origin)return route.abort();
      if(url.pathname==="/api/auth/me")return route.fulfill({json:{user:null}});
      if(url.pathname==="/api/auth/alternative")return route.fulfill({json:{google:false,passkeys:false}});
      if(url.pathname==="/api/auth/register"&&req.method()==="POST"){
        const b=req.postDataJSON();assert.equal(b.email,"owner@example.invalid");assert.equal(b.consent.termsAccepted,true);assert.equal(b.consent.adultConfirmed,false);
        assert.ok(Object.values(b.consent.choices).every(x=>x===false));registrations++;
        return route.fulfill({status:202,json:{activationRequired:true,delivery:"accepted"}});
      }
      if(url.pathname==="/api/auth/registration-resend"&&req.method()==="POST")return route.fulfill({json:{ok:true}});
      if(!["GET","HEAD"].includes(req.method()))return route.abort();
      if(url.pathname.startsWith("/api/"))return route.fulfill({json:{}});
      return route.continue();
    });
    const fits=async()=>assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
    await page.goto(new URL("/app?activation=confirmed",base).href);
    const login=page.locator("#panel-login");
    await login.waitFor();
    await login.getByText(/Email confirmed/).waitFor();
    assert.equal(await page.locator("#panel-register").count(),0);
    assert.equal(await page.getByRole("tab",{name:"Sign up"}).count(),0);
    await login.getByLabel("Email address").waitFor();
    await login.getByLabel("Password",{exact:true}).waitFor();
    assert.equal(await login.getByRole("link",{name:"Forgot password?"}).getAttribute("href"),"/forgot-password");
    await fits();
    if(process.env.REG_CAPTURE_DIR){
      await page.goto(new URL("/app?activation=signin",base).href);await login.waitFor();
      await page.addStyleTag({content:"nextjs-portal{display:none!important}"});
      await page.screenshot({path:process.env.REG_CAPTURE_DIR+"/sign-in-"+width+".png"});
    }
    await login.getByRole("link",{name:"Create a studio account"}).click();
    await page.waitForURL("**/studio/register");
    await page.getByRole("heading",{name:"Create your studio"}).waitFor();
    assert.equal(await page.locator("#panel-login").count(),0);
    await fits();
    if(process.env.REG_CAPTURE_DIR){await page.addStyleTag({content:"nextjs-portal{display:none!important}"});await page.screenshot({path:process.env.REG_CAPTURE_DIR+"/registration-"+width+".png"});}
    await page.locator("#shopName").fill("Example Atelier");
    for(let i=0;i<3;i++)await page.getByRole("button",{name:"Continue",exact:true}).click();
    await page.locator("#fullName").fill("Example Owner");
    await page.locator("#reg-email").fill("owner@example.invalid");
    await page.locator("#reg-password").fill("synthetic-password");
    await page.locator("#reg-confirm").fill("synthetic-password");
    await page.getByRole("button",{name:"Continue",exact:true}).click();
    await page.getByRole("checkbox",{name:/I accept the Terms of Use/}).check();
    await page.getByRole("button",{name:"Create studio account"}).click();
    await page.waitForURL("**/studio/registration-sent");
    await page.getByRole("heading",{name:"Check your email"}).waitFor();
    assert.equal(registrations,1);assert.equal(await page.locator("#panel-login, #panel-register").count(),0);
    await fits();
    if(process.env.REG_CAPTURE_DIR){await page.addStyleTag({content:"nextjs-portal{display:none!important}"});await page.screenshot({path:process.env.REG_CAPTURE_DIR+"/confirmation-"+width+".png"});}
    await page.getByRole("link",{name:"Back to sign in"}).click();
    await login.waitFor();
    assert.equal(await page.locator("#panel-register").count(),0);
    await page.goto(new URL("/app?mode=register&ref=old",base).href);
    await page.waitForURL("**/studio/register?ref=old");
    await page.getByRole("heading",{name:"Create your studio"}).waitFor();
    console.log(width+"px dedicated sign-in/registration/activation waiting/legacy link passed");
   }finally{await page.close();}
  }
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
