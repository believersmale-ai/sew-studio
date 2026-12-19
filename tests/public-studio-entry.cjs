// Run against a local production build. Never submit a form or use a live account.
const assert = require("node:assert/strict");
const { chromium } = require("playwright");
const base = new URL(process.env.MOBILE_ENTRY_URL || "http://127.0.0.1:3000");
assert.ok(["127.0.0.1", "localhost", "[::1]"].includes(base.hostname));

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.MOBILE_ENTRY_CHROMIUM || undefined });
  try {
    for (const width of [320, 390, 768, 1440]) {
      const page = await browser.newPage({ viewport: { width, height: 850 }, reducedMotion: "reduce", serviceWorkers: "block" });
      page.setDefaultTimeout(15_000);
      const assertFits = async () => assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
      try {
        await page.route("**/*", async route => {
          const req = route.request();
          if (new URL(req.url()).origin !== base.origin || !["GET", "HEAD"].includes(req.method())) return route.abort();
          if (/\/api\/auth\/me(?:\?|$)/.test(req.url())) return route.fulfill({ status: 401, json: { error: "Not signed in" } });
          return route.continue();
        });
        await page.goto(base.href);
        await assertFits();
        const header = page.getByRole("banner");
        const signIn = /sign in|enter your studio/i;
        assert.equal(await header.getByRole("link", { name: signIn }).count(), 0);
        if (width < 1280) {
          await header.getByRole("button", { name: "Open menu" }).click();
          await header.getByRole("link", { name: "Academy", exact: true }).waitFor();
          assert.equal(await header.getByRole("link", { name: signIn }).count(), 0);
          await page.keyboard.press("Escape");
        }
        const story = page.getByRole("group", { name: "Atelier photo chapters" });
        for (const [label, source] of [["Materials", "/site/thread.webp"], ["In the studio", "/site/seamstress.webp"], ["Handwork", "/site/hero.webp"]]) {
          const chapter = story.getByRole("button", { name: label, exact: true });
          await chapter.press("Enter");
          assert.equal(await chapter.getAttribute("aria-pressed"), "true");
          const image = page.locator("#atelier-image img");
          assert.equal(await image.getAttribute("src"), source);
          assert.ok(await image.evaluate(async el => { await el.decode(); return el.naturalWidth > 0; }));
        }
        await assertFits();
        const quote = page.getByRole("slider", { name: "Target profit" });
        await quote.press("End");
        await page.getByText("GHS 1,400", { exact: true }).waitFor();

        const createStudio = page.getByRole("link", { name: "Create your studio account", exact: true }).first();
        assert.equal(await createStudio.getAttribute("href"), "/app?mode=register");
        await createStudio.click();
        await page.waitForURL("**/app?mode=register");
        await page.getByRole("heading", { name: "Create your studio" }).waitFor();
        assert.equal(await page.getByRole("button", { name: "Continue to sign in", exact: true }).count(), 0);
        assert.equal(await page.locator("#panel-login").count(), 0);
        await assertFits();
        await page.goto(base.href);
        await page.getByRole("contentinfo").getByRole("link", { name: signIn }).waitFor();
        console.log(`${width}px: public header, quote, direct studio sign-up and footer passed`);
      } finally { await page.close(); }
    }
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
