const { dismissSeasonalGreeting } = require("./fixture-dismiss-new-year.cjs");
// Use a local production build. No real session or API writes are sent.
const assert = require("node:assert/strict");
const { randomUUID } = require("node:crypto");
const { chromium } = require("playwright");
const base = new URL(process.env.STUDIO_TEST_URL || "http://127.0.0.1:3100");
assert.ok(["127.0.0.1", "localhost", "[::1]"].includes(base.hostname));

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.STUDIO_TEST_CHROMIUM || undefined });
  try {
    const studioId = randomUUID();
    const ownerId = randomUUID();
    let syncedCosting = null;
    for (const [failures, width] of [[1,390],[2,768],[1,1440]]) {
      const page = await browser.newPage({ viewport: {width,height:950}, reducedMotion:"reduce", serviceWorkers:"block" });await dismissSeasonalGreeting(page);
      try {
        page.setDefaultTimeout(12_000);
        const user={id:ownerId,role:"madam",fullName:"Test Owner",shopId:studioId,shop:{id:studioId,name:"Example Studio",currency:"GHS",plan:"enterprise"}};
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
          if(url.pathname==="/api/orders/cost-draft"){
            if(req.method()==="GET") return route.fulfill({json:{studioId,draft:syncedCosting}});
            if(req.method()==="PUT"){
              const payload=JSON.parse(req.postData());
              assert.equal(payload.studioId, studioId);
              assert.doesNotMatch(JSON.stringify(payload), /fixture-customer|Sample Customer|Test linen dress|requestId/i);
              if(payload.revision !== (syncedCosting?.revision ?? null)) return route.fulfill({status:409,json:{error:"conflict"}});
              syncedCosting = payload.fields === null ? null : {revision:randomUUID(),fields:payload.fields};
              return route.fulfill({json:{studioId,draft:syncedCosting}});
            }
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
        if (width !== 1440) {
          const local = page.getByRole("region", { name: "Local costing draft" });
          const materials = page.getByRole("spinbutton", { name: "Materials cost" });
          const shopDrafts = () => page.evaluate(() => Object.keys(sessionStorage).filter(k => k.startsWith("sewsiness:order-cost-draft:v1:")).map(k => [k, JSON.parse(sessionStorage.getItem(k))]));
          assert.equal((await shopDrafts()).length, 0, "draft not stored without opting in");
          await materials.fill("42.75");
          await page.context().setOffline(true);
          await local.getByRole("button", {name:"Save costing draft", exact:true}).click();
          await local.getByText("Costing saved in this tab. No order was sent.", { exact:true }).waitFor();
          const saved = await shopDrafts();
          assert.equal(saved.length, 1);
          assert.deepEqual(Object.keys(saved[0][1]).sort(), ["currency","fabric","labour","manualPrice","markup","other","savedAt"]);
          assert.equal(saved[0][1].fabric, "42.75");
          assert.doesNotMatch(JSON.stringify(saved), /fixture-customer|Sample Customer|Test linen dress|requestId/i);
          await materials.fill("84");
          await local.getByRole("button", { name:"Restore costing draft", exact:true }).click();
          assert.equal(await materials.inputValue(), "84", "restoring must not overwrite an edited cost without confirmation");
          await local.getByRole("button", { name:"Keep current costing", exact:true }).click();
          assert.equal(await materials.inputValue(), "84");
          await local.getByRole("button", { name:"Restore costing draft", exact:true }).click();
          await local.getByRole("button", { name:"Confirm replacement of current costing", exact:true }).focus();
          await page.keyboard.press("Enter");
          await local.getByText("Costing restored. Recheck the values before you create the order.", { exact:true }).waitFor();
          assert.equal(await materials.inputValue(), "42.75");
          assert.equal(await garment.inputValue(), "Test linen dress");
          assert.equal(payloads.length, 0, "offline draft never submits an order");
          assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
          const tabletOrPhone = width === 390 ? "Phone" : "Tablet";
          console.log(`${tabletOrPhone} ${width}px: local costing opt-in, privacy allowlist, explicit conflict review, restored figure, no submission passed offline.`);
          await page.context().setOffline(false);
          await page.getByText("Sync costing between devices", { exact:true }).click();
          const checkSync = page.getByRole("button", {name:"Check synced costing", exact:true});
          await checkSync.click();
          if (width === 390) {
            await page.getByRole("button", {name:"Sync current costing", exact:true}).click();
            await page.getByText("Costing synced. No order was sent.", {exact:true}).waitFor();
          } else {
            await page.getByText("Synced costing ready to review.", {exact:true}).waitFor();
            await materials.fill("12");
            await page.getByRole("button", {name:"Apply saved numbers to this form", exact:true}).click();
            assert.equal(await materials.inputValue(), "42.75", "phone costing passed to a separate tablet session");
            syncedCosting = {...syncedCosting, revision:randomUUID()};
            await materials.fill("35");
            await page.getByRole("button", {name:"Replace synced costing with current values", exact:true}).click();
            await page.getByText("The saved draft or studio changed. Check the synced draft again. Your current costing is unchanged.", {exact:true}).waitFor();
            assert.equal(await materials.inputValue(), "35");
            assert.equal(syncedCosting.fields.fabric, "42.75", "tablet cannot overwrite a newer server draft");
            await checkSync.click();
            await page.getByRole("button", {name:"Remove synced costing", exact:true}).click();
            await page.getByText("Synced costing removed.", {exact:true}).waitFor();
          }
          assert.equal(payloads.length, 0, "sync never submits an order");
        }
        await page.getByRole("button",{name:"Create order",exact:true}).evaluate(el=>{el.click();el.click();});
        if(failures===2){
          await page.getByRole("alert").filter({hasText:"The save hasn’t been confirmed."}).waitFor();
          assert.equal(await garment.inputValue(),"Test linen dress");
          assert.ok(await garment.isDisabled());
          await page.getByRole("button",{name:"Retry save",exact:true}).click();
        }
        await page.getByText("Order was already saved. No duplicate was created.",{exact:true}).waitFor();
        assert.equal(payloads.length,failures+1);
        if (width !== 1440) assert.equal(await page.evaluate(()=>Object.keys(sessionStorage).filter(k=>k.startsWith("sewsiness:order-cost-draft:v1:")).length), 0, "confirmed save clears restored draft");
        assert.match(payloads[0].requestId,/^[a-f0-9-]{36}$/);
        assert.ok(payloads.every(x=>JSON.stringify(x)===JSON.stringify(payloads[0])), "every replay uses exactly the same identifier and payload");
        console.log(failures===1 ? "Lost response recovered automatically." : "After a longer outage, Retry save recovered without a manual order search.");
      } finally { await page.close(); }
    }
  } finally { await browser.close(); }
})().catch(error=>{console.error(error);process.exitCode=1});
