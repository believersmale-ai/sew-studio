const { dismissSeasonalGreeting } = require("./fixture-dismiss-new-year.cjs");
// Run against a local build with synthetic studio data, never production.
// STUDIO_TEST_URL=http://127.0.0.1:3100 node tests/studio-header.cjs
const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const { chromium } = require("playwright");

const base = new URL(process.env.STUDIO_TEST_URL || "http://127.0.0.1:3100");
assert.ok(["127.0.0.1", "localhost", "[::1]"].includes(base.hostname));

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.STUDIO_TEST_CHROMIUM || undefined });
  try {
    for (const width of [320, 390, 768, 1440]) {
      const mobile = width < 1024;
      const studioName = width === 320 ? "An Especially Long Studio Name for Testing" : "Example Atelier";
      const page = await browser.newPage({ viewport: { width, height: 850 }, deviceScaleFactor: 2, isMobile: mobile, hasTouch: mobile, reducedMotion: "reduce", serviceWorkers: "block" });await dismissSeasonalGreeting(page);
      if(process.env.NEXT_PUBLIC_STUDIO_VOICE_NAV_ENABLED==="true")await page.addInitScript(()=>{
        window.SpeechRecognition=undefined;
        if(window.speechSynthesis){window.speechSynthesis.getVoices=()=>[];window.speechSynthesis.speak=()=>{throw Error("Unexpected speech")};window.speechSynthesis.cancel=()=>{};}
      });
      try {
        page.setDefaultTimeout(10_000);
        const user = { id: "owner", role: "madam", fullName: "Example Owner", email: "owner@example.invalid", shopId: "fixture", shop: { id: "fixture", name: studioName, currency: "GHS", plan: "enterprise" } };
        const settings = { currency: "GHS", studioName };
        const enabled = { dashboard: true, orders: true, payments: true, customers: true, board: true, fittings: true };
        const access = Object.fromEntries(Object.keys(enabled).map(key => [key, { view: true, edit: true }]));
        const order = { id: "example-order", garmentDesign: "Sample garment", customer: { id: "fixture-customer", name: "Sample customer" }, status: "In Production", createdAt: "2026-01-01T10:00:00Z", orderDate: "2000-01-01", sellingPrice: 1040, fabricCost: 300, labourCost: 150, otherCost: 50, overheadAmountSnapshot: 100, payments: [] };
        const waiting = {
          ...order, id: "waiting-order", garmentDesign: "Waiting enquiry fixture",
          status: "Enquiry", sellingPrice: 0, productionStartedAt: null,
          fittings: [{ id: "past-fitting", orderId: "waiting-order", date: "2000-01-01T10:30:00Z", status: "Scheduled" }],
        };
        let refreshStarted = 0, stageWrites = 0;
        let financeGate, stageGate;
        let orderData = { ...order, orderDate: "2026-01-01", payments: [
          { id: "new-payment", orderId: order.id, amount: 350.50, method: "Mobile Money", date: "2026-01-05", receiptNumber: "RCPT-2026-00001", receiptCurrency: "GHS" },
          { id: "old-payment", orderId: order.id, amount: 10, method: "Cash", date: "2026-01-04" },
        ] };
        const now = new Date();
        const currentMonth = now.toISOString().slice(0, 7);
        const previousMonth = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 15)).toISOString().slice(0, 10);
        const monthLabel = new Intl.DateTimeFormat("en-GB", { timeZone: "Africa/Accra", month: "long", year: "numeric" }).format(now);
        const bookedFixture = { ...order, id: "booked-profit-fixture", status: "Completed", orderDate: currentMonth + "-01", sellingPrice: 1500 };
        const lossFixture = { ...bookedFixture, id: "booked-loss-fixture", sellingPrice: 550 };
        const priorFixture = { ...bookedFixture, id: "prior-profit-fixture", orderDate: previousMonth, sellingPrice: 2500 };
        const uncostedFixture = { ...bookedFixture, id: "uncosted-fixture", sellingPrice: 700, fabricCost: 0, labourCost: 0, otherCost: 0, overheadAmountSnapshot: 0 };
        const fixtures = {
          "/api/auth/me": { user },
          "/api/menu-settings": enabled,
          "/api/role-access": { role: "madam", access },
          "/api/dashboard": { orders: [waiting, bookedFixture, lossFixture, priorFixture, uncostedFixture], payments: [], fittings: [], tasks: [], users: [], customers: [], settings },
          "/api/settings": settings,
          "/api/platform-settings": {},
          "/api/orders": [order, waiting],
          "/api/plan": { plan: "enterprise" },
        };
        await page.route("**/*", async route => {
          const req = route.request();
          const url = new URL(req.url());
          if (url.origin !== base.origin) return route.abort();
          if (url.pathname === "/api/orders/example-order" && req.method() === "PATCH") {
            stageWrites++;
            const { stageUpdate } = req.postDataJSON();
            assert.deepEqual(stageUpdate, { stage: "Pattern Drafting", state: "done" });
            if (stageGate) await stageGate;
            if (stageWrites === 1) return route.fulfill({ status: 500, json: { error: "Fixture update failed" } });
            orderData = { ...orderData, productionLog: { "Pattern Drafting": { state: "done" } } };
            return route.fulfill({ json: orderData });
          }
          if (!["GET", "HEAD"].includes(req.method())) return route.abort();
          if (url.pathname === "/api/orders/example-order") return route.fulfill({ json: orderData });
          if (url.pathname === "/api/orders/waiting-order") return route.fulfill({ json: waiting });
          if (url.pathname === "/api/orders" && financeGate) {
            refreshStarted++;
            await financeGate;
            return route.fulfill({ json: [{ ...order, sellingPrice: 1240 }, waiting] });
          }
          if (!url.pathname.startsWith("/api/")) return route.continue();
          return route.fulfill({ json: fixtures[url.pathname] ?? [] });
        });
        await page.goto(new URL("/app", base).href);
        const header = page.locator("[data-workspace-header]");
        const logo = header.getByRole("img", { name: "Sewsiness", exact: true });
        const heading = header.getByRole("heading", { level: 1 });
        const notifications = header.getByRole("button", { name: /^Notifications/ });
        const account = header.getByRole("button", { name: "Account menu", exact: true });
        await header.getByRole("heading", { level: 1, name: "Dashboard", exact: true }).waitFor();
        assert.equal(await header.getByText("Studio overview", { exact: true }).count(), 0);
        assert.equal(await header.locator("[data-overview-studio]").getAttribute("title"), studioName);
        const dashboard = page.locator(".atelier-home-dashboard");
        await dashboard.waitFor();
        assert.equal(await dashboard.getByRole("heading", { name: "Dashboard", exact: true }).count(), 0);
        assert.ok(await dashboard.evaluate(el => parseFloat(getComputedStyle(el).paddingTop) <= 16), "Home content starts close to its header");
        if (!mobile) {
          assert.equal(await logo.isVisible(), false, "the desktop sidebar already carries the brand");
          await header.getByRole("button", { name: "Collapse sidebar" }).click();
          assert.equal(await page.locator("#studio-sidebar").getAttribute("data-collapsed"), "true");
          await page.locator("#studio-sidebar").getByRole("img", {name:"Sewsiness",exact:true}).waitFor();
        }
        if (mobile) await logo.waitFor();
        await page.waitForFunction(mobile => {
          const img = document.querySelector(mobile?"[data-workspace-header] img[alt='Sewsiness']":"#studio-sidebar img[alt='Sewsiness']");
          return img?.complete && img.naturalWidth > 0 && decodeURIComponent(img.currentSrc).includes("/brand/sewsiness-wordmark.png");
        }, mobile);
        if (mobile) {
          assert.deepEqual(await header.evaluate(el => {
            const style = getComputedStyle(el);
            const mark = getComputedStyle(el.querySelector("[data-workspace-wordmark]"));
            return [style.backgroundColor, style.borderBottomWidth, style.boxShadow, mark.borderRightWidth, mark.boxShadow];
          }), ["rgb(255, 255, 255)", "0px", "none", "0px", "none"], "mobile masthead has no decorative rules");
          const attention = page.getByRole("region", { name: "Studio priorities" });
          await attention.waitFor();
          assert.equal(await attention.evaluate(el => getComputedStyle(el).backgroundColor), "rgb(255, 253, 252)");
          assert.equal(await attention.getByRole("button", { name: /Late orders/ }).evaluate(el => getComputedStyle(el).borderTopWidth), "0px");
          if (process.env.STUDIO_TEST_DASHBOARD && width === 390) {
            await page.getByRole("button", { name: "New order", exact: true }).waitFor();
            await page.screenshot({ path: process.env.STUDIO_TEST_DASHBOARD });
          }
        }
        async function openFinance() {
          if (mobile) {
            const dock = page.locator("[data-workspace-bottom-nav]");
            await dock.locator('[data-nav-destination="board"]').waitFor();
            assert.equal(await dock.locator('[data-nav-destination="payments"]').count(), 0);
            await header.getByRole("button", { name: "Workspace menu" }).click();
            await page.locator("[data-workspace-menu]").getByRole("button", { name: "Finance", exact: true }).click();
          } else {
            await page.getByRole("navigation", { name: "Primary", exact: true }).getByRole("button", { name: "Finance", exact: true }).click();
          }
        }
        if (!mobile) await header.getByRole("button", { name: "Expand sidebar" }).click();
        await openFinance();
        await header.getByRole("heading", { level: 1, name: "Finance", exact: true }).waitFor();
        await page.getByText("1 order with a balance", { exact: true }).waitFor();
        if (mobile) {
          const boxes = await Promise.all([logo.boundingBox(), heading.boundingBox(), notifications.boundingBox(), account.boundingBox()]);
          const [mark, title, bell, avatar] = boxes;
          assert.ok(mark.width >= 55 && mark.x >= 0 && mark.x + mark.width < title.x, "official logo is readable and does not overlap the title");
          assert.ok(title.x + title.width <= bell.x && bell.x + bell.width <= width, "the title and bell fit inside the phone");
          assert.ok(bell.width >= 44 && bell.height >= 44, "notification touch target stays usable");
          assert.ok(avatar && avatar.width >= 44 && avatar.height >= 44, "account touch target stays usable");
          assert.ok(bell.x + bell.width <= avatar.x && avatar.x + avatar.width <= width, "account avatar fits independently to the right of the bell");
          if (process.env.STUDIO_TEST_SCREENSHOT && width === 390) {
            await page.screenshot({ path: process.env.STUDIO_TEST_SCREENSHOT });
          }
        }
        assert.equal(await header.count(), 1);
        assert.equal(await account.count(), 1);
        if (mobile) assert.equal((await account.innerText()).trim(), "E", "initial appears without a profile photo");
        await account.click();
        const accountMenu = page.getByRole("menu");
        await accountMenu.getByRole("menuitem", { name: "My profile" }).waitFor();
        await accountMenu.getByRole("menuitem", { name: "Settings" }).waitFor();
        await accountMenu.getByRole("menuitem", { name: "Sign out" }).waitFor();
        assert.ok(await accountMenu.getByText("Example Owner").isVisible());
        if (process.env.STUDIO_TEST_ACCOUNT && width === 390) {
          await page.screenshot({ path: process.env.STUDIO_TEST_ACCOUNT, animations: "disabled" });
        }
        await page.keyboard.press("Escape");
        await accountMenu.waitFor({ state: "hidden" });
        assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
        await notifications.click();
        await header.getByRole("heading", { name: "Notifications" }).waitFor();
        await header.getByRole("button", { name: "Close notifications" }).click();
        const filter = page.getByRole("textbox", { name: "Search payments and balances" });
        await filter.fill("Sample customer");
        assert.equal(await filter.inputValue(), "Sample customer");
        await page.getByRole("button", { name: "Reset filters" }).click();
        assert.equal(await filter.inputValue(), "");
        const financeTools = page.locator("summary").filter({ hasText: /^More finance tools$/ });
        assert.ok(!(await financeTools.evaluate(el => el.parentElement.open)), "secondary tools are collapsed on arrival");
        const fixtureMoney = new Intl.NumberFormat("en-GB", { style: "currency", currency: "GHS", maximumFractionDigits: 0 });
        const allTime = page.getByRole("region", { name: "Order profit / loss · all time" });
        assert.equal(await allTime.locator("[data-finance-order-profit]").innerText(), fixtureMoney.format(440), "Finance includes a booked order from a prior month and no cash received");
        assert.ok(await allTime.isVisible(), "Owner order results are visible while More finance tools is still collapsed");
        await financeTools.click();
        for (const label of ["Receipt trends", "Cash movement", "Suppliers", "Wages", "Expenses"]) {
          const trigger = page.locator("summary").filter({ hasText: new RegExp(`^${label}$`) });
          await trigger.click();
          assert.ok(await trigger.evaluate(el => el.parentElement.open));
          await trigger.click();
          assert.ok(!(await trigger.evaluate(el => el.parentElement.open)));
        }
        await financeTools.click();
        const amounts = page.locator("[data-finance-amounts]");
        const refresh = page.getByRole("button", { name: "Refresh Finance" });
        const refreshStatus = page.locator("[data-finance-refresh-status]");
        assert.deepEqual(await amounts.locator("dt").allTextContents(), [
          "Received this month", "Received, all time", "Owed to you",
        ]);
        assert.deepEqual(await amounts.locator("dd").allTextContents(), [0, 0, 1040].map(value => fixtureMoney.format(value)));
        const previous = await amounts.innerText();
        let releaseFinance;
        financeGate = new Promise(resolve => { releaseFinance = resolve; });
        await refresh.focus();
        await page.keyboard.press("Enter");
        await refreshStatus.getByText("Refreshing Finance…", { exact: true }).waitFor();
        assert.equal(await amounts.innerText(), previous, "Figures remain visible during refresh");
        await refresh.evaluate(el => { el.click(); el.click(); });
        releaseFinance();
        await refreshStatus.getByText("Finance updated.", { exact: true }).waitFor();
        assert.equal(refreshStarted, 1);
        assert.notEqual(await amounts.innerText(), previous);
        financeGate = null;
        await page.getByRole("button", { name: /Sample garment.*Sample customer/ }).first().click();
        const production = page.getByRole("region", { name: "Garment Production", exact: true });
        const firstStage = production.getByRole("button", { name: /Pattern Drafting.*Mark complete/ });
        const feedback = page.locator('[data-stage-feedback="checklist"]');
        let releaseStage;
        stageGate = new Promise(resolve => { releaseStage = resolve; });
        await firstStage.focus();
        await page.keyboard.press("Enter");
        await feedback.getByText("Saving stage…", { exact: true }).waitFor();
        assert.ok(await firstStage.isDisabled());
        await firstStage.evaluate(el => { el.click(); el.click(); });
        releaseStage();
        await feedback.getByText("Could not save the stage. Try again.", { exact: true }).waitFor();
        assert.equal(stageWrites, 1);
        stageGate = null;
        await firstStage.click();
        await feedback.getByText("Pattern Drafting: completed.", { exact: true }).waitFor();
        await production.getByRole("button", { name: /Pattern Drafting.*Reopen/ }).waitFor();
        assert.equal(stageWrites, 2);
        assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
        console.log(`${width}px: Finance keeps figures during one refresh; guarded stage error and retry verified.`);
        await page.getByRole("tab", { name: "Receipts", exact: true }).click();
        const receipt = page.getByRole("article", { name: "Payment receipt RCPT-2026-00001" });
        await receipt.getByText("GHS 350.50", { exact: true }).waitFor();
        const [download] = await Promise.all([
          page.waitForEvent("download"),
          page.getByRole("button", { name: "Download PDF", exact: true }).click(),
        ]);
        assert.equal(download.suggestedFilename(), "RCPT-2026-00001.pdf");
        assert.equal((await fs.readFile(await download.path())).subarray(0,5).toString(), "%PDF-");
        await page.getByRole("combobox", { name: "Select payment" }).selectOption("old-payment");
        await page.getByRole("article", { name: "Payment receipt RCPT-old-payment" }).waitFor();
        console.log(`${width}px: direct payment receipt download and legacy reference passed.`);

        if (mobile) {
          await page.getByRole("button", { name: "Workspace menu" }).click();
          const menu = page.locator("[data-workspace-menu]");
          const destinations = menu.getByRole("navigation", { name: "Workspace destinations" });
          assert.ok(await destinations.getByRole("heading", { level: 3 }).count() > 0, "role-based destinations are grouped");
          const studioTools = destinations.getByRole("heading", { name: "Studio tools", exact: true });
          assert.equal(await studioTools.evaluate(el => getComputedStyle(el, "::before").content), "none", "section titles have no decorative dash");

          const dockDestinations = await page.locator("[data-workspace-bottom-nav] [data-nav-destination]").evaluateAll(items => items.map(item => item.dataset.navDestination));
          const menuDestinations = await destinations.locator("[data-nav-destination]").evaluateAll(items => items.map(item => item.dataset.navDestination));
          assert.equal(new Set(menuDestinations).size, menuDestinations.length, "More has no duplicate destinations");
          assert.ok(dockDestinations.every(key=>menuDestinations.includes(key)), "Complete menu includes all permitted daily shortcuts");
          assert.ok(dockDestinations.includes("fittings"), "Fittings replaces More in the owner dock when authorized");
          assert.equal(await page.locator("[data-workspace-bottom-nav]").getByRole("button",{name:"Workspace menu"}).count(),0);
          await destinations.getByRole("button", { name: "Studio insights", exact: true }).waitFor();

          const box = await menu.boundingBox();
          assert.ok(box.y >= 0 && box.y + box.height <= 851 && box.width <= width, "menu sheet fits on a phone");
          const menuSearch=menu.getByRole("searchbox", { name: "Filter menu", exact: true });
          await menuSearch.fill("Finance");
          await destinations.getByRole("button",{name:"Finance",exact:true}).waitFor();
          assert.equal(await destinations.getByRole("button",{name:"Team members",exact:true}).count(),0);
          await menuSearch.fill("");
          assert.equal(await menu.getByRole("combobox", { name: "Menu section", exact: true }).count(), 0);
          await destinations.getByRole("button", { name: "Team members", exact: true }).waitFor();
          await destinations.getByRole("button", { name: "Search studio records", exact: true }).waitFor();
          const close = menu.getByRole("button", { name: "Close workspace menu" });
          const menuTitle = menu.getByRole("heading", { name: "Menu", exact: true });
          assert.match(await menu.locator("[data-menu-photo]").evaluate(el => getComputedStyle(el).backgroundImage), /sewsiness-atelier-hero\.webp/);
          assert.equal(await menuTitle.evaluate(el => getComputedStyle(el).color), "rgb(255, 255, 255)");
          assert.ok(await menu.getByText(studioName, { exact: true }).isVisible(), "menu identifies the current studio");
          assert.equal(await close.evaluate(el => getComputedStyle(el).color), "rgb(255, 255, 255)");
          const titleRow = menu.locator("[data-workspace-menu-heading]");
          assert.ok((await titleRow.boundingBox()).height <= 82, "menu title uses a compact row at default text size");
          const closeBox = await close.boundingBox();
          assert.ok(closeBox.width >= 44 && closeBox.height >= 44, "close touch target stays usable");
          if (process.env.STUDIO_TEST_MENU && width === 390) {
            await menu.focus();
            await page.screenshot({ path: process.env.STUDIO_TEST_MENU });
          }
          await close.click();
          await menu.waitFor({ state: "hidden" });
          await page.getByRole("button", { name: "Workspace menu" }).click();
          await menu.getByRole("button", { name: "Search studio records", exact: true }).click();
          const records = page.getByRole("dialog", { name: "Search studio records" });
          await records.getByRole("searchbox", { name: "Search" }).fill("Team");
          await records.getByRole("button", { name: /Team members/ }).waitFor();
          await page.keyboard.press("Escape");
          await records.waitFor({ state: "hidden" });
          const money = page.locator("[data-dashboard-money-summary] > div");
          await money.first().waitFor();
          assert.equal(await money.count(), 3);
          const moneyLayout = await money.first().evaluate(el => getComputedStyle(el.parentElement).gridTemplateColumns.split(" ").length);
          assert.equal(moneyLayout, 3, "profit amount is separate from the three supporting amounts");
          const moneyCard = page.getByRole("region", { name: `Costed Profit · ${monthLabel.replace(/^([A-Za-z]{3})[A-Za-z]+ /,"$1 ")}` });
          assert.match(await moneyCard.evaluate(el => getComputedStyle(el).backgroundImage), /gradient/);
          const moneyHeading = moneyCard.getByRole("heading", { name: `Costed Profit · ${monthLabel.replace(/^([A-Za-z]{3})[A-Za-z]+ /,"$1 ")}` });
          assert.equal(await moneyHeading.evaluate(el => getComputedStyle(el).color), "rgb(248, 232, 238)", "the Money title stays light on burgundy");
          const profit = moneyCard.locator("[data-dashboard-profit]");
          assert.equal(await profit.innerText(), fixtureMoney.format(850), "unpaid order and booked loss contribute; prior month and missing costs do not");
          assert.ok((await profit.boundingBox()).width > (await money.first().boundingBox()).width);
          assert.ok(await money.evaluateAll(rows => rows.every(el => getComputedStyle(el).borderBottomWidth === "0px")));
          await moneyCard.getByRole("button", {name:/Profit calculation details/}).click();
          const profitDetails=page.getByRole("dialog",{name:/Profit \/ loss/});
          await profitDetails.getByText("Based on order dates in Ghana time. Profit applies only to costed orders, before other business expenses.", { exact: true }).waitFor();
          for(const label of ["Booked sales","Costed sales","Recorded costs"]) await profitDetails.getByText(label,{exact:true}).waitFor();
          await profitDetails.getByText(/1 booked order needs costing/).waitFor();
          await page.keyboard.press("Escape");await profitDetails.waitFor({state:"hidden"});
          assert.deepEqual(await money.locator("dt").allTextContents(), ["Sales (Booked sales, GHS)", "Costed (Costed sales, GHS)", "Costs (Recorded costs, GHS)"]);
          assert.deepEqual(await money.locator("dd").allTextContents(), [2750, 2050, 1200].map(value => new Intl.NumberFormat("en-GB",{maximumFractionDigits:0}).format(value)));
          await moneyCard.getByRole("button",{name:/1 booked order needs costing/}).waitFor();
          await moneyCard.getByRole("button", { name: "Finance", exact:true }).waitFor();
          assert.equal(await moneyCard.getByRole("button", { name: /GHS/ }).count(), 4, "all dashboard figures link to Finance");
          const actions = page.getByRole("region", { name: "Quick actions", exact: true });
          const newOrder = actions.getByRole("button", { name: "New order", exact: true });
          assert.equal(await newOrder.getAttribute("data-clean-button"), "primary");
          for (const label of ["Add customer", "Take measurement", "Record payment"]) {
            await actions.getByRole("button", { name: label, exact: true }).waitFor();
          }
          const pay = actions.getByRole("button", { name: "Record payment", exact: true });
          await pay.focus();
          await page.keyboard.press("Enter");
          const recordPayment = page.getByRole("dialog", { name: "Record payment", exact: true });
          await recordPayment.waitFor();
          await page.keyboard.press("Escape");
          await recordPayment.waitFor({ state: "hidden" });
          assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
          console.log(`${width}px: approved Home card hierarchy and existing payment route verified.`);
          const production = page.getByRole("heading", { name: "Production", exact: true }).locator("xpath=../..");
          const stage = production.getByRole("button", { name: /Garment Production/ });
          assert.equal(await stage.evaluate(el => getComputedStyle(el).borderTopWidth), "4px");
          await actions.getByRole("button", { name: "Take measurement", exact: true }).click();
          await page.getByText("Select the customer you want to take measurements for.", { exact: true }).waitFor();
          await page.locator('[data-workspace-bottom-nav] [data-nav-destination="dashboard"]').click();
          await page.getByRole("region", { name: "Quick actions", exact: true }).waitFor();
          if (width === 390) {
            const waitingButton = production.getByRole("button", { name: /1\s*Waiting/ });
            assert.equal(await page.getByText("No active orders", { exact: true }).count(), 1);
            await waitingButton.click();
            const waitingColumn = page.locator("#board-col-waiting");
            await waitingColumn.getByRole("heading", { name: "Waiting", exact: true }).waitFor();
            await waitingColumn.getByRole("button", { name: waiting.garmentDesign, exact: true }).click();
            await page.getByText("Overdue", { exact: true }).waitFor();
            assert.equal(await page.getByText(/In production for/).count(), 0);
          }
        }
        await account.click();
        await accountMenu.getByRole("menuitem", { name: "My profile" }).click();
        await header.getByRole("heading", { level: 1, name: "My profile", exact: true }).waitFor();
        await accountMenu.waitFor({ state: "hidden" });
        console.log(`${width}px: branding, payment tools, account menu and notifications passed`);
        // Keep the original finance amounts fixture independent from pagination.
        fixtures["/api/orders"] = Array.from({ length: 13 }, (_, index) => ({
          ...order, id: `page-order-${index}`, garmentDesign: `Pagination garment ${index}`,
        }));
        await page.goto(new URL("/app", base).href);
        const nav = page.getByRole("navigation", { name: mobile ? "Primary mobile navigation" : "Primary", exact: true });
        await nav.getByRole("button", { name: "Orders", exact: true }).click();
        const orderPager = page.locator('[data-atelier-surface="orders"]').getByRole("navigation", { name: "Record pagination" });
        const orderSize = width >= 1024 ? 10 : 2;
        await orderPager.getByText(`1–${orderSize} of 13 records`, { exact: true }).waitFor();
        await orderPager.getByRole("button", { name: "Next page" }).click();
        await orderPager.getByText(`${orderSize + 1}–${Math.min(orderSize * 2, 13)} of 13 records`, { exact: true }).waitFor();
        await openFinance();
        const financeSize = width >= 1024 ? 10 : 3;
        await page.locator('[data-atelier-surface="finance"]').getByText(`1–${financeSize} of 13 records`, { exact: true }).waitFor();
        assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
        console.log(`${width}px: Orders and Finance show the expected record ranges.`);
        // Production List: a stage-aware register on wider content, readable rows on phones/tablets.
        fixtures["/api/orders"] = [waiting,{...order,productionStage:"Pattern Drafting",deliveryDate:"2099-01-04",fittings:[{id:"list-fitting",orderId:order.id,date:"2099-01-02T10:00:00Z",status:"Scheduled"}]}];
        fixtures["/api/tasks"] = [{id:"list-task",orderId:order.id,title:"Check lining",status:"To Do",priority:"Normal",createdAt:"2026-01-01"}];
        await page.goto(new URL("/app",base).href);
        await nav.locator('[data-nav-destination="board"]').click();
        await page.getByRole("group",{name:"Production layout"}).getByRole("button",{name:/^list$/i}).click();
        const register=page.locator("[data-production-register]");
        await register.getByRole("heading",{name:"Production register"}).waitFor();
        await register.getByText("Pattern Drafting",{exact:true}).filter({visible:true}).waitFor();
        await register.getByText(/2 Jan 2099/).filter({visible:true}).waitFor();
        await register.getByText("1 open",{exact:true}).filter({visible:true}).waitFor();
        const table=register.getByRole("table",{name:"Orders grouped by production stage"});
        assert.equal(await table.isVisible(),width===1440,"wide content uses the register table");
        await page.getByRole("textbox",{name:"Search production orders"}).fill("Sample garment");
        await page.getByRole("status").filter({hasText:"1 matching order"}).waitFor();
        assert.equal(await register.getByRole("button",{name:/Waiting enquiry fixture/}).count(),0);
        assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth));
        console.log(`${width}px: production register shows actual step, fitting, task count and search.`);
      } finally {
        await page.close();
      }
    }
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
