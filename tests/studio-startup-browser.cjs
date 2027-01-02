const { dismissSeasonalGreeting } = require("./fixture-dismiss-new-year.cjs");
// Test only a local synthetic build; no actual account, provider or email.
const assert = require("node:assert/strict");
const { chromium } = require("playwright");
const base = new URL(process.env.MOBILE_ENTRY_URL || "http://127.0.0.1:3000");
assert.ok(["127.0.0.1", "localhost", "[::1]"].includes(base.hostname));

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.MOBILE_ENTRY_CHROMIUM || undefined });
  try {
    for (const [width, height, motion] of [[320, 680, "reduce"], [390, 844, "no-preference"], [768, 1024, "reduce"], [1440, 900, "no-preference"]]) {
      const page = await browser.newPage({ viewport: { width, height }, reducedMotion: motion, serviceWorkers: "block" });await dismissSeasonalGreeting(page);
      page.setDefaultTimeout(20_000);
      let releaseSession;
      const sessionGate = new Promise(resolve => { releaseSession = resolve; });
      let verifySession = false;
      const user = { id: "synthetic-owner", role: "madam", fullName: "Synthetic Owner", email: "owner@example.invalid", shopId: "synthetic-studio", shop: { id: "synthetic-studio", name: "Synthetic Atelier", currency: "GHS", plan: "enterprise" } };
      try {
        await page.route("**/*", async route => {
          const req = route.request(), url = new URL(req.url());
          if (url.origin !== base.origin || !["GET", "HEAD"].includes(req.method())) return route.abort();
          if (url.pathname === "/api/auth/me") {
            await sessionGate;
            return verifySession ? route.fulfill({ json: { user } }) : route.fulfill({ status: 401, json: { error: "Not signed in" } });
          }
          if (url.pathname === "/api/dashboard") return route.fulfill({ json: { orders: [], payments: [], customers: [], users: [], tasks: [], fittings: [], settings: { currency: "GHS" } } });
          if (url.pathname === "/api/role-access") return route.fulfill({ json: { role: "madam", access: {}, granted: [] } });
          if (url.pathname === "/api/platform-settings" || url.pathname === "/api/menu-settings" || url.pathname === "/api/settings") return route.fulfill({ json: {} });
          if (url.pathname.startsWith("/api/")) return route.fulfill({ json: [] });
          return route.continue();
        });
        await page.goto(new URL("/app", base).href);
        const loading = page.locator('[data-studio-startup="loading"]');
        await loading.waitFor();
        await loading.getByRole("img", { name: "Sewsiness – Fashion Atelier Management" }).evaluate(async img => { if(!img.complete)await new Promise((resolve,reject)=>{img.addEventListener("load",resolve,{once:true});img.addEventListener("error",reject,{once:true});}); await img.decode(); if(!img.naturalWidth||img.getAttribute("src")!=="/brand/sewsiness-wordmark.png")throw Error("Official logo failed to load"); });
        assert.equal(await loading.getByRole("img", { name: "Sewsiness – Fashion Atelier Management" }).count(), 1);
        assert.equal(await page.getByText("Synthetic Atelier", { exact: true }).count(), 0);
        assert.equal(await page.locator("#panel-login").count(), 0);
        if (motion === "reduce") assert.equal(await page.locator("[data-startup-progress]").evaluate(el => getComputedStyle(el).animationName), "none");
        if (process.env.STUDIO_STARTUP_SCREENSHOTS && width === 390) {
          await page.screenshot({ path: process.env.STUDIO_STARTUP_SCREENSHOTS + "/Sewsiness-Launch-Loading-Phone.png" });
        }
        if (width === 320) {
          await page.getByRole("button", { name: "Retry opening studio" }).waitFor({ timeout: 15_000 });
        }
        releaseSession();
        const intro = page.locator('[data-studio-startup="ready"]');
        await intro.waitFor();
        await intro.getByRole("img", { name: "Sewsiness – Fashion Atelier Management" }).evaluate(async img => { if(!img.complete)await new Promise((resolve,reject)=>{img.addEventListener("load",resolve,{once:true});img.addEventListener("error",reject,{once:true});}); await img.decode(); if(!img.naturalWidth||img.getAttribute("src")!=="/brand/sewsiness-wordmark.png")throw Error("Official logo failed to load"); });
        await intro.getByRole("heading", { name: "Your atelier, in focus." }).waitFor();
        const cta = intro.getByRole("button", { name: "Continue to sign in" });
        assert.equal(await cta.count(), 1);
        const bounds = await cta.boundingBox();
        assert.ok(bounds && bounds.y + bounds.height <= height + 1, `CTA outside viewport at ${width}px: ${JSON.stringify(bounds)}`);
        assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
        if (process.env.STUDIO_STARTUP_SCREENSHOTS && [390,768,1440].includes(width)) {
          await page.screenshot({ path: process.env.STUDIO_STARTUP_SCREENSHOTS + `/Sewsiness-Launch-${width === 390 ? "Phone" : width === 768 ? "Tablet" : "Desktop"}.png` });
        }
        await cta.press("Enter");
        await page.locator("#panel-login").waitFor();
        assert.equal(await intro.count(), 0);
        await page.goto(new URL("/studio", base).href);
        await page.locator("#panel-login").waitFor();
        assert.equal(await intro.count(), 0, "legacy sign-in must bypass launch gateway");
        await page.goto(new URL("/app?mode=register", base).href);
        await page.getByRole("heading", { name: "Create your studio" }).waitFor();
        assert.equal(await intro.count(), 0, "dedicated registration must bypass introductory splash");
        verifySession = true;
        await page.goto(new URL("/app", base).href);
        await page.locator("[data-workspace-header]").getByRole("heading", { name: "Dashboard" }).waitFor();
        assert.equal(await intro.count(), 0, "verified sessions open the studio directly");
        assert.equal(await page.locator("[data-workspace-header]").count(), 1);
        console.log(`${width}px: launch, recovery, sign-in/registration bypass and verified workspace passed`);
      } finally { releaseSession(); await page.close(); }
    }
  } finally { await browser.close(); }
})().catch(err => { console.error(err); process.exitCode = 1; });
