// Run against a disposable loopback-only release; no live actions or requests.
const assert = require("node:assert/strict");
const { chromium } = require("playwright");
const base = new URL(process.env.STUDIO_TEST_URL || "http://127.0.0.1:3240");
assert.equal(base.hostname, "127.0.0.1");
(async () => {
 const browser = await chromium.launch({headless:true,executablePath:process.env.STUDIO_TEST_CHROMIUM||undefined,args:["--no-sandbox"]});
 try {
  for (const width of [320,390,768,1440]) {
   const page=await browser.newPage({viewport:{width,height:850},reducedMotion:"reduce",serviceWorkers:"block"});
   try {
    await page.route("**/*",route=>new URL(route.request().url()).origin===base.origin&&["GET","HEAD"].includes(route.request().method())?route.continue():route.abort());
    const visit=async path=>{await page.goto("about:blank");const r=await page.goto(new URL(path,base).href,{waitUntil:"domcontentloaded"});assert.equal(r.status(),200);await page.locator("h1").waitFor();await page.evaluate(()=>document.fonts.ready);};
    const fits=async()=>assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),width+"px overflow");
    const open=async id=>{await page.waitForFunction(id=>document.querySelector("#"+id+" > details")?.open,id);};
    await visit("/");
    await fits();
    assert.equal(await page.locator("[data-home-disclosure]").count(),7);
    assert.equal(await page.locator("[data-home-disclosure][open]").count(),0);
    const gate=page.getByRole("navigation",{name:"Explore Sewsiness"});
    const dest=await gate.getByRole("link").evaluateAll(links=>links.map(a=>a.getAttribute("href")));
    assert.deepEqual(dest,["/#app","/academy","/ready-to-wear","/#products"]);
    const closedHeight=await page.evaluate(()=>document.documentElement.scrollHeight);
    if(width<1280){
     const menu=page.getByRole("button",{name:"Open menu"});
     await menu.click();
     await page.getByRole("banner").getByRole("link",{name:"Academy",exact:true}).focus();
     await page.keyboard.press("Escape");
     assert.equal(await menu.evaluate(el=>el===document.activeElement),true);
    }
    // Native gateway, same hash after manually closing, back and forward.
    await gate.getByRole("link",{name:/Studio management/}).click();
    await open("app");
    assert.equal(await page.evaluate(()=>location.hash),"#app");
    await page.locator("#app summary").press("Enter");
    await page.waitForFunction(()=>!document.querySelector("#app > details").open);
    await gate.getByRole("link",{name:/Studio management/}).click();
    await open("app");
    await gate.getByRole("link",{name:/Business resources/}).click();
    await open("products");
    assert.equal(await page.evaluate(()=>location.hash),"#products");
    await page.goBack();await open("app");assert.equal(await page.evaluate(()=>location.hash),"#app");
    await page.goForward();await open("products");assert.equal(await page.evaluate(()=>location.hash),"#products");
    for(const [fragment,id] of [["#app","app"],["#products","products"],["#contact","contact"],["#who","who"],["#training","training"],["#platform","app"],["#resources","products"]]){
      await visit("/"+fragment);await open(id);await fits();await page.waitForTimeout(120);
      // The section heading clears the sticky navigation after the direct load.
      const y=await page.locator("#"+id).evaluate(el=>el.getBoundingClientRect().top);
      const headerBottom=await page.getByRole("banner").evaluate(el=>el.getBoundingClientRect().bottom);
      assert.ok(y>=headerBottom-2,fragment+" landed behind header: "+y+" / "+headerBottom);
    }
    // Full original content remains rendered and every detail can be opened.
    await visit("/");
    for(const id of ["shop","who","app","training","products","contact","get-started"]){await page.locator("#"+id+" summary").click();await open(id);}
    await fits();
    assert.ok(await page.evaluate(()=>document.documentElement.scrollHeight)>closedHeight*1.8,"Opening detail restores full page");
    await page.locator("#app [data-studio-planner-screen] img").scrollIntoViewIfNeeded();
    assert.equal(await page.locator("#app [data-editorial-owner-photo]").count(),5);
    assert.equal(await page.locator("#app [data-studio-planner-screen] img").evaluate(async img=>{await img.decode();return img.naturalWidth;}),1440);
    const images=await page.locator("#main img").evaluateAll(async imgs=>{for(const img of imgs){img.loading="eager";}return Promise.all(imgs.map(async img=>{try{await img.decode();return {src:img.getAttribute("src"),ok:img.naturalWidth>0};}catch{return {src:img.getAttribute("src"),ok:false};}}));});
    assert.ok(images.every(img=>img.ok),JSON.stringify(images.filter(img=>!img.ok)));
    for(const text of ["Our mission","Our vision","True cost","Market Runs","Business Projection","Inventory","Free training"])assert.ok(await page.getByText(text,{exact:true}).first().isVisible(),text);
    assert.ok(await page.getByRole("link",{name:/Basic Client Measurement Sheet/}).isVisible());
    // Fixture content uses same published catalogue source and exact product deep link.
    if(process.env.HOMEPAGE_GATEWAY_FIXTURE==="1"){
      assert.equal(await page.locator('#shop a[aria-label="Order Fixture garment from Fixture Atelier"]').getAttribute("href"),"/ready-to-wear/11111111-1111-4111-8111-111111111111?product=22222222-2222-4222-8222-222222222222");
      assert.ok(await page.locator("#training").getByRole("link",{name:/Fixture learning programme/}).isVisible());
      assert.equal(await page.locator("#explore img[alt='Featured garment from Fixture Atelier']").count(),1);
    }
    console.log(width+"px: seven detail sections, four gateways, old fragments, history, "+images.length+" original/representative images, layout and keyboard passed");
    if(process.env.HOMEPAGE_GATEWAY_SCREENSHOTS){await visit("/");await page.locator("#explore img").evaluateAll(async imgs=>{for(const img of imgs)img.loading="eager";await Promise.all(imgs.map(img=>img.decode()));});await page.screenshot({path:process.env.HOMEPAGE_GATEWAY_SCREENSHOTS+"/"+width+".png",fullPage:true});}
   } finally {await page.close();}
  }
  // Content remains in the server response, rather than being fetched only
  // on expansion. The existing Next.js root loading boundary streams HTML and
  // requires its normal runtime to reveal that response on initial page load.
  const page=await browser.newPage({javaScriptEnabled:false,viewport:{width:390,height:850}});
  try {
    const response=await page.request.get(base.href);
    assert.equal(response.status(),200);
    const html=await response.text();
    assert.ok(html.includes('data-home-disclosure'));
    assert.ok(html.includes('True cost'));
    assert.ok(html.includes('Our mission'));
  } finally {await page.close();}

 } finally {await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
