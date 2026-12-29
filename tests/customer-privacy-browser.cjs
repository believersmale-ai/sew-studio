const assert=require("node:assert/strict"),crypto=require("node:crypto"),{chromium}=require("playwright");
const base=new URL(process.env.STUDIO_TEST_URL||"http://127.0.0.1:3100");
assert.ok(["127.0.0.1","localhost","[::1]"].includes(base.hostname));
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.STUDIO_TEST_CHROMIUM||undefined});
 try{
  for(const width of [390,1440]){
   const mobile=width<768,page=await browser.newPage({viewport:{width,height:900},isMobile:mobile,hasTouch:mobile,serviceWorkers:"block",reducedMotion:"reduce"});
   try{
    page.setDefaultTimeout(20000);
    const uid=crypto.randomUUID(),shopId=crypto.randomUUID(),cid=crypto.randomUUID(),user={id:uid,role:"madam",fullName:"Example owner",email:"owner@example.invalid",shopId,shop:{id:shopId,name:"Example studio",currency:"GHS",plan:"enterprise"}};
    const scope=crypto.createHash("sha256").update("customer-privacy:"+uid+":"+shopId+":"+cid).digest("hex");
    const customer={id:cid,name:"Example customer",phone:"0100000000",email:"sample@example.invalid",createdAt:"2026-01-01T10:00:00Z",_orderCount:0};
    const enabled={dashboard:true,orders:true,payments:true,customers:true,board:true},access=Object.fromEntries(Object.keys(enabled).map(k=>[k,{view:true,edit:true}]));
    let state={scope,noticeVersion:"2026-12-26.1",notice:null,contacts:{email_marketing:true,sms_marketing:true,whatsapp_marketing:false},marketing:{email_marketing:null,sms_marketing:null,whatsapp_marketing:null}},writes=[];
    const fixtures={"/api/auth/me":{user},"/api/menu-settings":enabled,"/api/role-access":{role:"madam",access},"/api/settings":{studioName:"Example Atelier",currency:"GHS"},"/api/platform-settings":{},"/api/dashboard":{orders:[],payments:[],fittings:[],tasks:[],users:[],customers:[]},"/api/orders":[],"/api/plan":{plan:"enterprise"},"/api/customers":[customer],["/api/customers/"+cid]:{customer,orders:[],measurements:[],feedback:[],styleConcepts:[],quotes:[],paymentHistory:[]}};
    await page.route("**/*",async route=>{
     const req=route.request(),url=new URL(req.url());
     if(url.origin!==base.origin)return route.abort();
     if(url.pathname==="/api/customers/"+cid+"/privacy"){
      if(req.method()==="GET")return route.fulfill({json:state});
      const v=req.postDataJSON();writes.push({method:req.method(),body:v});assert.equal(v.scope,scope);assert.equal(v.confirmed,true);
      const record={revision:crypto.randomUUID(),decision:v.action==="record-notice"?"recorded":v.action==="grant-marketing"?"granted":"withdrawn",evidence:v.authority??v.evidence??"withdrawal_report",noticeVersion:state.noticeVersion,recordedAt:"2026-12-26T00:00:00Z"};
      if(v.action==="record-notice"){assert.equal(req.method(),"POST");state={...state,notice:record};}
      else {assert.equal(req.method(),v.action==="withdraw-marketing"?"DELETE":"POST");state={...state,marketing:{...state.marketing,[v.purpose]:record}};}
      return route.fulfill({json:state});
     }
     if(!["GET","HEAD"].includes(req.method()))return route.abort();
     if(!url.pathname.startsWith("/api/"))return route.continue();
     return route.fulfill({json:fixtures[url.pathname]??[]});
    });
    await page.goto(new URL("/app",base).href);
    await page.getByRole("navigation",{name:mobile?"Primary mobile navigation":"Primary",exact:true}).getByRole("button",{name:"Customers",exact:true}).click();
    await page.locator("[data-customer-list]").getByRole("button",{name:/Example customer/}).click();
    const panel=page.locator("[data-customer-privacy]");await panel.waitFor();assert.equal(await panel.evaluate(el=>el.open),false);
    await panel.locator("summary").click();
    const grants=panel.getByRole("button",{name:"Record opt-in",exact:true});assert.equal(await grants.count(),3);assert.ok(await grants.first().isDisabled());
    await panel.getByRole("button",{name:"Record notice discussion"}).click();
    const save=panel.getByRole("button",{name:"Save privacy choice"});assert.ok(await save.isDisabled());
    await panel.getByRole("checkbox").check();await save.click();await panel.getByText("Choice recorded. No message was sent.",{exact:true}).waitFor();
    assert.ok(await grants.nth(0).isEnabled());assert.ok(await grants.nth(2).isDisabled());
    await grants.nth(0).click();assert.ok(await save.isDisabled());
    await panel.getByRole("checkbox").nth(0).check();assert.ok(await save.isDisabled());await panel.getByRole("checkbox").nth(1).check();await save.click();
    await panel.getByText("Opt-in recorded",{exact:false}).waitFor();
    await panel.getByRole("button",{name:"Record withdrawal"}).first().click();assert.ok(await save.isDisabled());await panel.getByRole("checkbox").check();await save.click();await panel.getByText("Withdrawn",{exact:false}).waitFor();
    assert.equal(writes.length,3);assert.equal(writes[1].body.adultCustomerConfirmed,true);assert.equal(writes[2].method,"DELETE");
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    console.log(width+"px: customer notice, explicit per-channel opt-in, distinct withdrawal, mobile/desktop overflow passed.");
   }finally{await page.close()}
  }
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
