// Use a local production build. No real session or API writes are sent.
const assert = require("node:assert/strict");
const { chromium } = require("playwright");
const base = new URL(process.env.STUDIO_TEST_URL || "http://127.0.0.1:3100");
assert.ok(["127.0.0.1", "localhost", "[::1]"].includes(base.hostname));

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.STUDIO_TEST_CHROMIUM || undefined });
  try {
    for (const failures of [1, 2]) {
      const page = await browser.newPage({ viewport: {width:1440,height:950}, reducedMotion:"reduce", serviceWorkers:"block" });
      try {
        page.setDefaultTimeout(12_000);
        const user={id:"owner",role:"madam",fullName:"Test Owner",shopId:"fixture",shop:{id:"fixture",name:"Example Studio",currency:"GHS",plan:"enterprise"}};
        const customer={id:"fixture-customer",name:"Sample Customer"};
        const settings={currency:"GHS",studioName:"Example Studio"};
        const permitted={orders:{view:true,edit:true},dashboard:{view:true,edit:true}};
        const payloads=[];
        await page.route("**/*",async route=>{
          const req=route.request(), url=new URL(req.url());
          if(url.origin!==base.origin) return route.abort();
          if(url.pathname==="/api/orders/reliable-save" && req.method()==="POST"){
            const body=JSON.parse(req.postData()); payloads.push(body);
            if(payloads.length<=failures) return route.abort("connectionreset");
            return route.fulfill({json:{id:body.requestId,saveOutcome:"recovered"}});
          }
          if(!["GET","HEAD"].includes(req.method())) return route.abort();
          const fixtures={
            "/api/auth/me":{user},
            "/api/menu-settings":{orders:true,dashboard:true},
            "/api/role-access":{role:"madam",access:permitted},
            "/api/dashboard":{orders:[],payments:[],fittings:[],tasks:[],users:[],customers:[customer],settings},
            "/api/customers":[customer],
            "/api/customers/fixture-customer":{measurements:[]},
            "/api/platform-settings":{},
            "/api/settings":settings,
          };
          if(url.pathname in fixtures) return route.fulfill({json:fixtures[url.pathname]});
          return url.pathname.startsWith("/api/") ? route.fulfill({json:[]}) : route.continue();
        });
        await page.goto(new URL("/app",base).href);
        await page.getByRole("button",{name:"Orders",exact:true}).first().click();
        await page.getByRole("button",{name:"New order",exact:true}).last().click();
        await page.getByRole("combobox").filter({hasText:"Select a customer…"}).click();
        await page.getByRole("option",{name:"Sample Customer"}).click();
        const garment=page.getByPlaceholder("Silhouette, fabric, colour, detailing…");
        await garment.fill("Test linen dress");
        await page.getByRole("button",{name:"Create order",exact:true}).evaluate(el=>{el.click();el.click();});
        if(failures===2){
          await page.getByRole("alert").filter({hasText:"The save hasn’t been confirmed."}).waitFor();
          assert.equal(await garment.inputValue(),"Test linen dress");
          assert.ok(await garment.isDisabled());
          await page.getByRole("button",{name:"Retry save",exact:true}).click();
        }
        await page.getByText("Order was already saved. No duplicate was created.",{exact:true}).waitFor();
        assert.equal(payloads.length,failures+1);
        assert.match(payloads[0].requestId,/^[a-f0-9-]{36}$/);
        assert.ok(payloads.every(x=>JSON.stringify(x)===JSON.stringify(payloads[0])), "every replay uses exactly the same identifier and payload");
        console.log(failures===1 ? "Lost response recovered automatically." : "After a longer outage, Retry save recovered without a manual order search.");
      } finally { await page.close(); }
    }
  } finally { await browser.close(); }
})().catch(error=>{console.error(error);process.exitCode=1});
