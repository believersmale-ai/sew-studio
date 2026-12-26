// Run against a locally built candidate, not production. Mock all private API responses.
const assert = require("node:assert/strict");
const {chromium}=require("playwright");
const base = new URL(process.env.STUDIO_TEST_URL || "http://127.0.0.1:3240");
assert.ok(["127.0.0.1","localhost"].includes(base.hostname));
const token="a".repeat(43);
const imagePath="/api/files/00000000-0000-4000-8000-000000000001";
const fixture={customer:{id:"fixture-customer",name:"Fixture Customer"},shop:{id:"fixture-shop",name:"Fixture Studio",currency:"GHS",contactPhone:"+233200000001",contactEmail:"owner@example.test",policies:null},orders:[{id:"fixture-order",garmentDesign:"Fixture dress",designImage:imagePath,orderDate:"2026-12-21",deliveryDate:"2027-01-21",status:"In Production",sellingPrice:500,payments:[{id:"fixture-payment",amount:50,date:"2026-12-21",method:"Cash"}],fittings:[]}]};
(async()=>{
  const browser=await chromium.launch({executablePath:process.env.STUDIO_TEST_CHROMIUM,headless:true,args:["--no-sandbox"]});
  try{
    for(const width of [390,1440]){
      const page=await browser.newPage({viewport:{width,height:900}});
      const calls=[];
      await page.route("**/*",async route=>{
        const req=route.request(), url=new URL(req.url());
        if(url.origin!==base.origin)return route.abort();
        if(url.pathname.startsWith("/api/")){
          calls.push({url:req.url(),auth:req.headers().authorization,referrer:req.headers().referer,method:req.method()});
          if(url.pathname==="/api/portal/access")return route.fulfill({json:fixture});
          if(url.pathname==="/api/portal/access/notifications")return route.fulfill({json:req.method()==="PATCH"?{ok:true}:[]});
          if(url.pathname===imagePath)return route.fulfill({contentType:"image/png",body:Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jgo8AAAAASUVORK5CYII=","base64")});
          return route.abort();
        }
        return route.continue();
      });
      const path=width===390?"/portal?token="+token:"/portal#token="+token;
      const initial=await page.goto(new URL(path,base).href);
      assert.equal(initial.headers()["referrer-policy"],"no-referrer");
      await page.getByText("Fixture dress",{exact:true}).waitFor();
      await page.locator('img[src^="blob:"]').waitFor();
      await page.getByText("Call the studio",{exact:true}).waitFor();
      assert.equal(await page.getByText("Call the studio",{exact:true}).getAttribute("href"),"tel:+233200000001");
      assert.equal(await page.evaluate(()=>location.search),"");
      assert.equal(await page.evaluate(()=>location.hash),"#token="+token);
      await page.waitForTimeout(1700);
      assert.ok(calls.some(call=>call.url.endsWith(imagePath)));
      assert.ok(calls.some(call=>call.method==="PATCH"));
      for(const call of calls){
        assert.ok(!call.url.includes(token),"tracking credential must not appear in API URL");
        assert.equal(call.auth,"Bearer "+token);
        assert.ok(!call.referrer,"private calls must not transmit referrer");
      }
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),"no horizontal overflow");
      await page.close();
    }
    console.log("PASS: legacy query scrub, private bearer requests, protected file, mobile and desktop");
  }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exit(1);});
