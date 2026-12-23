// Every route uses the disposable local release. Customer requests use synthetic
// browser fixtures; no production account, token, transaction or message.
const assert = require("node:assert/strict");
const {chromium} = require("playwright");
const base = new URL(process.env.STUDIO_TEST_URL || "http://127.0.0.1:3240");
assert.equal(base.hostname,"127.0.0.1");
(async()=>{
 const b=await chromium.launch({executablePath:process.env.STUDIO_TEST_CHROMIUM||undefined,args:["--no-sandbox"]});
 const shared=["/","/our-story","/academy","/ready-to-wear","/products/studio-systems","/privacy","/terms","/academy/verify"];
 const utilities=["/ready-to-wear/track","/ready-to-wear/payment","/verify-certificate"];
 try{
  for(const width of [320,390,768,1440]){
   const p=await b.newPage({viewport:{width,height:850},reducedMotion:"reduce",serviceWorkers:"block"});
   const calls=[];
   try{
    await p.route("**/*",async route=>{
     const req=route.request(),u=new URL(req.url());
     if(u.origin!==base.origin)return route.abort();
     if(u.pathname==="/api/ready-to-wear/track"&&req.method()==="POST"){
      calls.push({route:"track",body:req.postDataJSON()});
      return route.fulfill({json:{title:"Sample garment",quantity:1,size:"M",color:"Burgundy",total:100,status:"Processing",payment_status:"Paid",payment_method:"manual"}});
     }
     if(u.pathname==="/api/public/academy/certificates/verify"){
      calls.push({route:"verify",code:u.searchParams.get("code")});
      return route.fulfill({json:{status:"valid",recipientName:"Sample learner",programmeTitle:"Sample course",issuedAt:"2026-01-01"}});
     }
     return ["GET","HEAD"].includes(req.method())?route.continue():route.abort();
    });
    for(const path of [...shared,...utilities]){
     const res=await p.goto(new URL(path,base).href,{waitUntil:"domcontentloaded"});
     assert.equal(res.status(),200,path);
     await p.locator("h1").waitFor();
     await p.evaluate(()=>document.fonts.ready);
     assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),width+" "+path);
     if(shared.includes(path)){
      assert.equal(await p.locator(".public-site-shell").count(),1);
      const footer=p.getByRole("contentinfo");
      assert.equal(await footer.getByRole("link",{name:"Privacy",exact:true}).getAttribute("href"),"/privacy");
      assert.equal(await footer.getByRole("link",{name:"Terms",exact:true}).getAttribute("href"),"/terms");
      assert.equal(await footer.getByRole("link",{name:"Track my order",exact:true}).getAttribute("href"),"/ready-to-wear/track");
     }
     if(path==="/"){
      const cta=p.getByRole("link",{name:"Create your studio account",exact:true}).first();
      assert.equal(await cta.getAttribute("href"),"/app?mode=register");
      const hero=p.locator("#atelier-image");
      if(width<1024){const [a,b]=await Promise.all([cta.boundingBox(),hero.boundingBox()]);assert.ok(a.y+a.height<b.y,"Mobile CTA precedes the hero image");}
     }
     if(utilities.includes(path))assert.equal(await p.getByRole("link",{name:"Sewsiness home",exact:true}).getAttribute("href"),"/");
    }
    await p.goto(new URL("/ready-to-wear/track",base).href);
    await p.getByLabel("Order number").fill("sample-order");
    await p.getByLabel("Checkout phone").fill("0200000000");
    await p.getByRole("button",{name:"Check order status"}).click();
    await p.getByText("Sample garment",{exact:true}).waitFor();
    assert.deepEqual(calls[0],{route:"track",body:{orderId:"sample-order",phone:"0200000000"}});
    await p.goto(new URL("/verify-certificate",base).href);
    await p.getByLabel("Certificate verification code").fill("00000000-0000-4000-8000-000000000000");
    await p.getByRole("button",{name:"Verify certificate"}).click();
    await p.getByText("Valid certificate",{exact:true}).waitFor();
    assert.equal(calls[1].code,"00000000-0000-4000-8000-000000000000");
    assert.equal(calls.length,2);
    console.log(width+"px: eleven public routes, navigation, sample tracking and verification passed");
   }finally{await p.close();}
  }
 }finally{await b.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
