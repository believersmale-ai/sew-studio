const { dismissSeasonalGreeting } = require("./fixture-dismiss-new-year.cjs");
// Exercise the signed-in Studio entrypoint using isolated customer fixtures.
const assert = require("node:assert/strict");
const { chromium } = require("playwright");
const base = new URL(process.env.STUDIO_TEST_URL || "http://127.0.0.1:3100");
assert.ok(["127.0.0.1", "localhost", "[::1]"].includes(base.hostname));

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.STUDIO_TEST_CHROMIUM || undefined });
  try {
    for (const width of [320,390,768,1440]) {
      const mobile = width < 1024;
      const page = await browser.newPage({ viewport: { width, height: 850 }, deviceScaleFactor: 2, isMobile: mobile, hasTouch: mobile, reducedMotion: "reduce", serviceWorkers: "block" });await dismissSeasonalGreeting(page);
      try {
        page.setDefaultTimeout(15000);
        const user = { id: "owner", role: "madam", fullName: "Example Owner", email: "owner@example.invalid", shopId: "fixture", shop: { id: "fixture", name: "Example Atelier", currency: "GHS", plan: "enterprise" } };
        const enabled = { dashboard: true, orders: true, payments: true, customers: true, board: true };
        const access = Object.fromEntries(Object.keys(enabled).map(key => [key, {view:true, edit:true}]));
        const samples = [
          {id:"a",name:"Ama Mensah",entrySource:"Referral",customerType:"VIP",city:"Accra",_orderCount:2,createdAt:"2026-01-01T10:00:00Z"},
          ...Array.from({length:12},(_,i)=>({id:"b"+i,name:`Customer ${String(i).padStart(2,"0")}`,entrySource:"Instagram",customerType:"New Customer",city:"Wa",_orderCount:0,createdAt:"2026-01-02T10:00:00Z"})),
        ];
        let customers = [samples[0]];
        const fixtures = {"/api/auth/me":{user},"/api/menu-settings":enabled,"/api/role-access":{role:"madam",access},"/api/settings":{studioName:"Example Atelier",currency:"GHS"},"/api/platform-settings":{},"/api/dashboard":{orders:[],payments:[],fittings:[],tasks:[],users:[],customers:[]}, "/api/orders":[], "/api/plan":{plan:"enterprise"}};
        await page.route("**/*", async route => {
          const req = route.request(), url = new URL(req.url());
          if (url.origin !== base.origin || !["GET","HEAD"].includes(req.method())) return route.abort();
          if (url.pathname === "/api/customers") return route.fulfill({json:customers});
          if (!url.pathname.startsWith("/api/")) return route.continue();
          return route.fulfill({json: fixtures[url.pathname] ?? []});
        });
        async function openRoster() {
          await page.goto(new URL("/app",base).href);
          const nav=page.getByRole("navigation",{name: mobile?"Primary mobile navigation":"Primary",exact:true});
          await nav.getByRole("button",{name:"Customers",exact:true}).click();
          const list=page.locator("[data-customer-list]");
          await list.getByRole("button",{name:/Ama Mensah/}).waitFor();
          return list;
        }
        let list=await openRoster();
        const toolbar=page.locator("[data-customer-toolbar]");
        const search=toolbar.getByRole("textbox",{name:"Search customers"});
        const filterButton=toolbar.getByRole("button",{name:/^Filters/});
        const sources=page.locator("[data-customer-sources]");
        assert.ok(await list.getByRole("button",{name:/Ama Mensah/}).isVisible());
        assert.ok(!(await sources.evaluate(el=>el.open)),"secondary sources collapsed");
        assert.equal(await page.getByRole("navigation",{name:"Record pagination"}).count(),0,"single page hides pager");
        assert.ok((await list.boundingBox()).y < (await sources.boundingBox()).y);
        assert.ok((await list.boundingBox()).y+(await list.boundingBox()).height<(await page.viewportSize()).height-75,"customer is above bottom navigation");
        assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth));
        if(width===390&&process.env.CUSTOMERS_PREVIEW_DIR) await page.screenshot({path:process.env.CUSTOMERS_PREVIEW_DIR+"/customers-actual.png"});
        if(await filterButton.isVisible()){
          await filterButton.click();
          const sheet=page.getByRole("dialog",{name:"Filters",exact:true});await sheet.waitFor();
          await sheet.getByRole("combobox",{name:"Filter by entry source"}).selectOption("Instagram");
          await sheet.getByRole("button",{name:"Show 0 customers"}).waitFor();
          await page.keyboard.press("Escape");await sheet.waitFor({state:"hidden"});
          assert.ok(await list.getByRole("button",{name:/Ama Mensah/}).isVisible(),"dismiss without applying preserves filter");
          await filterButton.click();await sheet.getByRole("button",{name:"Show 1 customer"}).waitFor();
          if(width===390&&process.env.CUSTOMERS_PREVIEW_DIR) await page.screenshot({path:process.env.CUSTOMERS_PREVIEW_DIR+"/filters-actual.png"});
          await sheet.getByRole("combobox",{name:"Filter by entry source"}).selectOption("Instagram");
          await sheet.getByRole("button",{name:"Show 0 customers"}).click();
          await page.getByText("No customers match your filters",{exact:true}).waitFor();
          await filterButton.click();await sheet.getByRole("button",{name:"Reset filters"}).click();
          await sheet.getByRole("button",{name:"Show 1 customer"}).click();
          await list.getByRole("button",{name:/Ama Mensah/}).waitFor();
          assert.ok(await filterButton.evaluate(el=>el.getBoundingClientRect().height>=44));
        } else {
          const select=toolbar.getByRole("combobox",{name:"Filter by entry source"});
          await select.selectOption("Instagram");
          await page.getByText("No customers match your filters",{exact:true}).waitFor();
          await toolbar.getByRole("button",{name:"Reset filters"}).click();
          await list.getByRole("button",{name:/Ama Mensah/}).waitFor();
        }
        await search.fill("no match");await page.getByText("No customers match your filters",{exact:true}).waitFor();
        await toolbar.getByRole("button",{name:"Reset filters"}).click();
        await list.getByRole("button",{name:/Ama Mensah/}).waitFor();
        // Multiple pages and source shortcuts retain full functionality.
        customers = samples;
        list=await openRoster();
        const pager=page.getByRole("navigation",{name:"Record pagination"});
        const size=width>=1024?12:3;
        await pager.getByText(`1–${size} of 13 records`,{exact:true}).waitFor();
        await pager.getByRole("button",{name:"Next page"}).click();
        await pager.getByText(`${size+1}–${Math.min(size*2,13)} of 13 records`,{exact:true}).waitFor();
        await sources.locator("summary").click();await sources.getByRole("button",{name:/Referral/}).click();
        await list.getByRole("button",{name:/Ama Mensah/}).waitFor();
        assert.equal(await pager.count(),0,"filter resets to first page, no redundant page navigation");
        assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth));
        console.log(width+"px Customers: compact search, filters, source shortcuts and pagination passed.");
      } finally { await page.close(); }
    }
  } finally { await browser.close(); }
})().catch(error => {console.error(error);process.exitCode=1;});
