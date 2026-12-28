// Run with two locally built Next.js servers. All studio data is synthetic.
// STUDIO_RELEASE_A=http://127.0.0.1:3184 STUDIO_RELEASE_B=http://127.0.0.1:3185 node tests/studio-live-release.cjs
const assert = require("node:assert/strict");
const http = require("node:http");
const { chromium } = require("playwright");

const targets = [process.env.STUDIO_RELEASE_A, process.env.STUDIO_RELEASE_B].map(value => {
  const url = new URL(value);
  assert.equal(url.protocol, "http:");
  assert.ok(["127.0.0.1", "localhost"].includes(url.hostname));
  return url;
});

const studioName = "Example Atelier";
const user = { id: "fixture-user", fullName: "Example Owner", email: "owner@example.test", role: "madam", shopId: "fixture-shop", shop: { id: "fixture-shop", name: studioName, currency: "GHS", plan: "enterprise" } };
const settings = { studioName, currency: "GHS" };
const customer = { id: "fixture-customer", name: "Example Customer" };
const order = { id: "fixture-order", customer, customerId: customer.id, garmentDesign: "Example linen dress", sellingPrice: 1040, fabricCost: 100, labourCost: 50, priority: "Normal", orderDate: "2025-02-12", payments: [], status: "Confirmed", createdAt: "2025-02-12T10:00:00Z" };
const settingsFixture = {
  "/api/settings": settings,
  "/api/menu-settings": { enabled: {}, modes: {}, academyPaidUntil: "2099-01-01" },
  "/api/platform-settings": {},
  "/api/role-access": { role: "madam", granted: [], access: {} },
  "/api/workspace/activities": { activities: [] },
  "/api/staff-workspaces": { studios: [], activeStudio: null },
  "/api/dashboard": { orders: [order], customers: [customer], payments: [], fittings: [], tasks: [], users: [], settings },
  "/api/customers": [customer],
  "/api/orders": [order],
  "/api/costing/accuracy": { total: 0, accurate: 0, accuracyPercent: null, trend: [], rows: [] },
  "/api/plan": { plan: "enterprise" },
  "/api/ready-to-wear/analytics": {
    month: "2026-12",
    summary: { paid_orders: 0, revenue: "0", units: "0", unknown_cost_orders: 0, known_gross_profit: "0", known_cost_revenue: "0" },
    inventory: { units: "0", retail_value: "0", low_variants: 0, known_stock_cost: "0", unknown_stock_units: "0" },
    products: [],
  },
};
const session = "sew_session=rollout-fixture";
const allowed = ["GET", "HEAD"];

async function main() {
  const versions = await Promise.all(targets.map(async target => {
    const response = await fetch(new URL("/api/studio-release", target));
    assert.equal(response.status, 200);
    assert.match(response.headers.get("cache-control"), /no-store/);
    const { release } = await response.json();
    assert.match(release, /^[a-zA-Z0-9_-]{1,128}$/);
    for (const path of ["/app", "/studio", "/app?mode=register"]) {
      const document = await fetch(new URL(path, target));
      assert.equal(document.status, 200);
      assert.match(document.headers.get("cache-control"), /no-store/);
      assert.match(await document.text(), new RegExp(release));
    }
    return release;
  }));
  assert.notEqual(versions[0], versions[1], "builds must have distinct IDs");

  let active = 0;
  let failRelease = false;
  let updatesChecked = 0;
  let authReads = 0;
  const errors = [];
  const proxy = http.createServer((req, res) => {
    const target = new URL(req.url, targets[active]);
    const path = target.pathname;
    const api = path.startsWith("/api/");
    if (!allowed.includes(req.method)) {
      errors.push("Unexpected write: " + req.method + " " + path);
      res.writeHead(405).end();
      return;
    }
    if (path === "/api/studio-release") {
      updatesChecked += 1;
      if (req.headers.cookie) errors.push("Release checks must not send cookies");
      if (failRelease) {
        res.writeHead(503, { "Cache-Control": "no-store" }).end();
        return;
      }
    } else if (api) {
      let data = settingsFixture[path] ?? [];
      if (path === "/api/auth/me") {
        const signedIn = (req.headers.cookie ?? "").includes(session);
        if (signedIn) authReads++;
        data = { user: signedIn ? user : null };
      }
      res.writeHead(200, { "Content-Type": "application/json", "Cache-Control": "no-store" }).end(JSON.stringify(data));
      return;
    }
    const upstream = http.get(target, { headers: { ...req.headers, host: target.host } }, upstreamRes => {
      res.writeHead(upstreamRes.statusCode, upstreamRes.headers);
      upstreamRes.pipe(res);
    });
    upstream.on("error", () => res.writeHead(502).end());
  });
  await new Promise(resolve => proxy.listen(0, "127.0.0.1", resolve));
  const origin = `http://127.0.0.1:${proxy.address().port}`;
  const browser = await chromium.launch({ executablePath: process.env.STUDIO_TEST_CHROMIUM || undefined });
  try {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 840 }, isMobile: true, hasTouch: true });
    await ctx.addCookies([{ name: "sew_session", value: "rollout-fixture", url: origin, httpOnly: true, sameSite: "Lax" }]);
    const page = await ctx.newPage();
    page.setDefaultTimeout(10000);
    page.on("pageerror", error => { errors.push(error.stack ?? error.message); console.error(error); });
    const notice = page.getByRole("complementary", { name: "Studio update" });
    const title = name => page.locator("[data-workspace-header]").getByRole("heading", { level: 1, name, exact: true });
    const mobileNav = page.getByRole("navigation", { name: "Primary mobile navigation" });
    const openFinance = async () => {
      await page.locator("[data-workspace-header]").getByRole("button", { name: "Workspace menu" }).click();
      await page.locator("[data-workspace-menu]").getByRole("button", { name: "Finance", exact: true }).click();
    };
    const checkNow = async () => {
      const checked = updatesChecked;
      const response = page.waitForResponse(r => r.url() === origin + "/api/studio-release");
      await page.evaluate(() => window.dispatchEvent(new Event("online")));
      await response;
      assert.ok(updatesChecked > checked);
    };

    const startup = page.waitForResponse(r => r.url() === origin + "/api/studio-release");
    await page.goto(origin + "/app");
    await title("Dashboard").waitFor();
    assert.equal((await startup).status(), 200);
    await page.waitForFunction(() => Boolean(navigator.serviceWorker.controller));
    assert.equal(await notice.count(), 0, "same build must not prompt");
    await openFinance();
    await title("Finance").waitFor();
    await page.getByText("1 order with a balance", { exact: true }).waitFor();
    const search = page.getByRole("textbox", { name: "Search payments and balances" });
    await search.fill("Keep this unsaved text");
    failRelease = true;
    await checkNow();
    assert.equal(await notice.count(), 0, "failed checks must not interrupt work");
    assert.equal(await search.inputValue(), "Keep this unsaved text");

    active = 1;
    failRelease = false;
    await checkNow();
    await notice.getByRole("button", { name: "Reload Studio" }).waitFor();
    assert.equal(await search.inputValue(), "Keep this unsaved text", "a release must not reload a form or reset current input");
    await search.clear();
    if (process.env.STUDIO_TEST_SCREENSHOT) await page.screenshot({ path: process.env.STUDIO_TEST_SCREENSHOT });
    const previousAuthReads = authReads;
    const reloaded = page.waitForResponse(r => r.url() === origin + "/app" && r.request().isNavigationRequest());
    await notice.getByRole("button", { name: "Reload Studio" }).click();
    assert.match(await (await reloaded).text(), new RegExp(versions[1]));
    await title("Dashboard").waitFor();
    assert.ok(authReads > previousAuthReads, "the original session cookie was used after reload");
    assert.equal(await notice.count(), 0);
    await openFinance();
    await page.getByText("1 order with a balance", { exact: true }).waitFor();
    assert.ok(await page.getByText("GHS 1,040", { exact: true }).first().isVisible());
    assert.ok(await page.getByRole("img", { name: "Sewsiness" }).first().isVisible());

    const reopened = await ctx.newPage();
    const loaded = await reopened.goto(origin + "/app");
    assert.match(await loaded.text(), new RegExp(versions[1]), "reopening uses the new build without a download");
    await reopened.getByRole("heading", { level: 1, name: "Dashboard", exact: true }).waitFor();

    // Opening each top-level owner destination all the way through its lazy view
    // catches missing build chunks and broken navigation, not business-logic bugs.
    const desktop = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    await desktop.addCookies([{ name: "sew_session", value: "rollout-fixture", url: origin, httpOnly: true, sameSite: "Lax" }]);
    const workspace = await desktop.newPage();
    workspace.setDefaultTimeout(7500);
    workspace.on("pageerror", error => { errors.push(error.stack ?? error.message); console.error(error); });
    await workspace.goto(origin + "/studio");
    const primary = workspace.getByRole("navigation", { name: "Primary", exact: true });
    const destinations = {
      dashboard: "Dashboard", customers: "Customers", messages: "Messages", orders: "Orders",
      board: "Production board", fittings: "Fittings", tasks: "Tasks", "style-assist": "Style assist",
      quote: "Quotes", payments: "Finance", costing: "True cost", projection: "Business projection",
      "accra-runs": "Market runs", assets: "Inventory", contacts: "Contacts", "asset-register": "Asset register",
      "ready-to-wear": "Ready-to-wear shop", team: "Team members", community: "Community",
      curriculum: "Curriculum", webinars: "Webinars & training", progress: "Training progress", portfolio: "Portfolio",
      certificate: "Certificate", settings: "Settings", "studio-sop": "Sewsiness SOPs",
      "about-studio": "About Sewsiness", "staff-workspaces": "Other studios", profile: "My profile",
    };
    for (const [key, name] of Object.entries(destinations)) {
      try { await primary.locator(`[data-nav-destination="${key}"]`).click(); }
      catch (error) { console.error("Remaining page:", (await workspace.locator("body").innerText()).slice(-700)); throw error; }
      await workspace.locator("[data-workspace-header]").getByRole("heading", { level: 1, name, exact: true }).waitFor();
      await workspace.getByRole("status").filter({ hasText: /^Loading page…$/ }).waitFor({ state: "hidden" });
      assert.equal(await workspace.getByRole("heading", { name: /is unavailable|access not yet granted|you do not have access/i }).count(), 0, key);
      assert.deepEqual(errors, [], key);
      console.log("Opened:", name);
    }
    assert.deepEqual(errors, []);
    console.log(`Verified two real builds, an active service worker, safe reload, same synthetic session and balance, and ${Object.keys(destinations).length} owner destinations.`);
  } finally {
    await browser.close();
    await new Promise(resolve => proxy.close(resolve));
  }
}
main().catch(error => { console.error(error); process.exitCode = 1; });
