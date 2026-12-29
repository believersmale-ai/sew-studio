// With Playwright available and a local Next server running:
// NODE_PATH=/path/to/test-runner/node_modules node tests/mobile-entry.cjs
const assert = require("node:assert/strict");
const { chromium } = require("playwright");

const base = new URL(process.env.MOBILE_ENTRY_URL || "http://127.0.0.1:3000");
if (!["127.0.0.1", "localhost", "[::1]"].includes(base.hostname)) {
  throw new Error("Run the mobile entry test against a local server only.");
}

async function hasBrand(element) {
  const image = element.locator("img[alt='Sewsiness']:visible").first();
  await image.waitFor({ state: "visible" });
  assert.match(decodeURIComponent(await image.getAttribute("src")), /\/brand\/sewsiness-wordmark\.png/);
  await image.scrollIntoViewIfNeeded();
  assert.ok(await image.evaluate(async el => { await el.decode(); return el.naturalWidth > 0; }));
}

async function noHorizontalOverflow(page) {
  const overflows = await page.evaluate(() => [
    document.documentElement,
    document.querySelector(".clean-login"),
  ].filter(Boolean).map(el => el.scrollWidth - el.clientWidth));
  assert.ok(overflows.every(amount => amount <= 1), `Horizontal overflow: ${overflows}`);
}

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.MOBILE_ENTRY_CHROMIUM || undefined });
  try {
    for (const width of [320, 390, 768, 1280]) {
      const context = await browser.newContext({ viewport: { width, height: 680 }, reducedMotion: "reduce", serviceWorkers: "block" });
      try {
        const page = await context.newPage();
        // No sign-in, registration, or other write is sent to the server.
        await context.route("**/*", async route => {
          if (route.request().method() !== "GET" && route.request().method() !== "HEAD") return route.abort();
          if (/\/api\/(?:freelancer-auth|auth)\/me(?:\?|$)/.test(route.request().url())) {
            return route.fulfill({ status: 401, json: { error: "Not signed in" } });
          }
          return route.continue();
        });
        await page.goto(new URL("/app", base).href);
        const intro = page.getByRole("button", { name: "Continue to sign in", exact: true });
        const studio = page.locator("#panel-login");
        await intro.or(studio).first().waitFor({ state: "visible" });
        if (await intro.isVisible()) await intro.click();
        await studio.waitFor({ state: "visible" });
        await hasBrand(page.locator("main"));
        await noHorizontalOverflow(page);
        if (width < 640) {
          const loginAction = studio.getByRole("button", { name: "Sign in", exact: true });
          const bounds = await loginAction.boundingBox();
          assert.ok(bounds && bounds.y + bounds.height <= 680, "Sign in should be visible without scrolling");
          assert.equal(await page.getByRole("tab", {name:"Sign up"}).count(), 0);
          await studio.getByRole("link",{name:"Create a studio account"}).click();
          await page.waitForURL("**/studio/register");
          await page.getByRole("heading",{name:"Create your studio"}).waitFor();
          assert.equal(await page.locator("#panel-login").count(),0);
          await page.locator("#panel-register").getByRole("link",{name:"Sign in",exact:true}).click();
          await studio.waitFor();
        }
        const freelancerSignIn = studio.getByRole("link", { name: "Freelancer sign in", exact: true });
        const freelancerSignUp = studio.getByRole("link", { name: "Create freelancer account", exact: true });
        assert.equal(await freelancerSignIn.getAttribute("href"), "/freelancer");
        await freelancerSignUp.click();
        await page.waitForURL("**/freelancer?mode=register");
        await page.locator("#fl-name").waitFor();
        await hasBrand(page.locator("main"));
        await noHorizontalOverflow(page);
        if (width < 640) {
          await page.getByRole("tab", { name: "Sign in", exact: true }).click();
        } else {
          await page.getByRole("button", { name: /Back to sign in/ }).click();
        }
        const freelancer = page.locator("#panel-login");
        await freelancer.getByLabel("Email address").waitFor();
        await freelancer.getByLabel("Password", { exact: true }).waitFor();
        assert.equal(await freelancer.getByRole("link", { name: "Studio sign in" }).getAttribute("href"), "/app");
        await freelancer.getByRole("link", { name: "Studio sign in" }).click();
        await page.waitForURL("**/app");

        await page.goto(base.href);
        const footer = page.getByRole("contentinfo");
        const explore = footer.getByRole("navigation", { name: "Footer navigation" });
        if (width < 640) await footer.locator("summary").filter({ hasText: "Explore" }).click();
        for (const [label, href] of [["The platform", "/#app"], ["Resources", "/#products"]]) {
          assert.equal(await explore.getByRole("link", { name: label, exact: true }).getAttribute("href"), href);
        }
        assert.equal(await footer.getByRole("link", { name: "Track my order", exact: true }).getAttribute("href"), "/ready-to-wear/track");
        if (width < 640) await footer.locator("summary").filter({ hasText: "Contact" }).click();
        const whatsapp = footer.getByRole("link", { name: /^WhatsApp\s+\+/i });
        await whatsapp.waitFor();
        assert.match(await whatsapp.getAttribute("href"), /^https?:/);
        assert.equal(await whatsapp.locator("span").last().evaluate(el => getComputedStyle(el).whiteSpace), "nowrap");
        await footer.getByRole("link", { name: "WhatsApp community" }).waitFor();
        await hasBrand(footer);
        await noHorizontalOverflow(page);
        console.log(`${width}px: studio login, freelancer signup and sign-in, and footer passed`);
      } finally {
        await context.close();
      }
    }
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
