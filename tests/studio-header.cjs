// Run against a local build with synthetic studio data, never production.
// STUDIO_TEST_URL=http://127.0.0.1:3100 node tests/studio-header.cjs
const assert = require("node:assert/strict");
const { chromium } = require("playwright");

const base = new URL(process.env.STUDIO_TEST_URL || "http://127.0.0.1:3100");
assert.ok(["127.0.0.1", "localhost", "[::1]"].includes(base.hostname));

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.STUDIO_TEST_CHROMIUM || undefined });
  try {
    for (const width of [320, 390, 768, 1440]) {
      const mobile = width < 768;
      const studioName = width === 320 ? "An Especially Long Studio Name for Testing" : "Example Atelier";
      const page = await browser.newPage({ viewport: { width, height: 850 }, deviceScaleFactor: 2, isMobile: mobile, hasTouch: mobile, reducedMotion: "reduce", serviceWorkers: "block" });
      try {
        page.setDefaultTimeout(10_000);
        const user = { id: "owner", role: "madam", fullName: "Example Owner", shopId: "fixture", shop: { id: "fixture", name: studioName, currency: "GHS", plan: "enterprise" } };
        const settings = { currency: "GHS", studioName };
        const enabled = { dashboard: true, orders: true, payments: true, customers: true };
        const access = Object.fromEntries(Object.keys(enabled).map(key => [key, { view: true, edit: true }]));
        const order = { id: "example-order", garmentDesign: "Sample garment", customer: { name: "Sample customer" }, sellingPrice: 1040, payments: [] };
        const fixtures = {
          "/api/auth/me": { user },
          "/api/menu-settings": enabled,
          "/api/role-access": { role: "madam", access },
          "/api/dashboard": { orders: [], payments: [], fittings: [], tasks: [], users: [], customers: [], settings },
          "/api/settings": settings,
          "/api/platform-settings": {},
          "/api/orders": [order],
          "/api/plan": { plan: "enterprise" },
        };
        await page.route("**/*", route => {
          const req = route.request();
          const url = new URL(req.url());
          if (url.origin !== base.origin || !["GET", "HEAD"].includes(req.method())) return route.abort();
          if (!url.pathname.startsWith("/api/")) return route.continue();
          return route.fulfill({ json: fixtures[url.pathname] ?? [] });
        });
        await page.goto(new URL("/app", base).href);
        const header = page.locator("[data-workspace-header]");
        const logo = header.getByRole("img", { name: "Sewsiness", exact: true });
        const heading = header.getByRole("heading", { level: 1 });
        const notifications = header.getByRole("button", { name: /^Notifications/ });
        await header.getByRole("heading", { level: 1, name: studioName, exact: true }).waitFor();
        if (!mobile) {
          assert.equal(await logo.count(), 0, "the desktop sidebar already carries the brand");
          await header.getByRole("button", { name: "Hide sidebar" }).click();
        }
        await logo.waitFor();
        await page.waitForFunction(() => {
          const img = document.querySelector("[data-workspace-header] img[alt='Sewsiness']");
          return img?.complete && img.naturalWidth > 0 && decodeURIComponent(img.currentSrc).includes("/brand/sewsiness-wordmark.png");
        });
        const payments = page.getByRole("navigation", { name: mobile ? "Primary mobile navigation" : "Primary", exact: true }).getByRole("button", { name: "Payments", exact: true });
        if (!mobile) await header.getByRole("button", { name: "Show sidebar" }).click();
        await payments.click();
        await header.getByRole("heading", { level: 1, name: "Payments", exact: true }).waitFor();
        await page.getByText("1 order with a balance", { exact: true }).waitFor();
        if (mobile) {
          const boxes = await Promise.all([logo.boundingBox(), heading.boundingBox(), notifications.boundingBox()]);
          const [mark, title, bell] = boxes;
          assert.ok(mark.width >= 96 && mark.x >= 0 && mark.x + mark.width < title.x, "official logo is readable and does not overlap the title");
          assert.ok(title.x + title.width <= bell.x && bell.x + bell.width <= width, "the title and bell fit inside the phone");
          assert.ok(bell.width >= 44 && bell.height >= 44, "notification touch target stays usable");
          if (process.env.STUDIO_TEST_SCREENSHOT && width === 390) {
            await page.screenshot({ path: process.env.STUDIO_TEST_SCREENSHOT });
          }
        }
        assert.equal(await header.count(), 1);
        assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
        await notifications.click();
        await header.getByRole("heading", { name: "Notifications" }).waitFor();
        await header.getByRole("button", { name: "Close notifications" }).click();
        console.log(`${width}px: masthead, Payments and notifications passed`);
      } finally {
        await page.close();
      }
    }
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
