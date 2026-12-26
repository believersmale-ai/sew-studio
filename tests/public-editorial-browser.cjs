const { chromium } = require("playwright");
const assert = require("node:assert/strict");
const origin = new URL(process.env.STUDIO_TEST_URL || "http://127.0.0.1:3240");
assert.equal(origin.hostname, "127.0.0.1", "Use the disposable local test server");

(async () => {
  const browser = await chromium.launch({
    headless: true,
    ...(process.env.STUDIO_TEST_CHROMIUM ? { executablePath: process.env.STUDIO_TEST_CHROMIUM } : {}),
    args: ["--no-sandbox"],
  });
  try {
    for (const width of [320, 390, 768, 1440]) {
      const vh = width < 768 ? 740 : 900;
      const page = await browser.newPage({ viewport: { width, height: vh }, reducedMotion: "no-preference" });
      await page.goto(origin.href, { waitUntil: "domcontentloaded" });
      await page.waitForFunction(() => document.documentElement.dataset.sewEditorialScroll === "true");
      assert.ok(await page.locator("[data-editorial-photo]").count() >= 5);
      assert.ok(await page.locator("[data-editorial-frame]").count() >= 11);
      assert.equal(await page.locator("[data-editorial-owner-photo]").count(), 5);
      await page.locator("#app > details > summary").click();
      const showcase = page.locator("[data-studio-planner-showcase]");
      const screen = page.locator("[data-studio-planner-screen]");
      const appImage = screen.locator("img");
      await screen.scrollIntoViewIfNeeded();
      await page.waitForFunction(() => document.querySelector("[data-studio-planner-screen] img")?.naturalWidth === 1440);
      await appImage.evaluate(img => img.decode());
      assert.equal(await appImage.evaluate(img => img.naturalWidth), 1440);
      const [showBox,screenBox,refBox] = await Promise.all([showcase.boundingBox(),screen.boundingBox(),page.locator('[data-editorial-owner-photo="digital-planning"]').locator('..').boundingBox()]);
      assert.ok(screenBox.width >= (width < 768 ? width - 80 : 290), "Actual planner remains prominent");
      assert.ok(screenBox.x >= showBox.x && screenBox.x+screenBox.width <= showBox.x+showBox.width+1, "Screenshot stays within showcase");
      const renderedImage = await appImage.boundingBox();
      assert.ok(renderedImage.x < screenBox.x && renderedImage.x + renderedImage.width >= screenBox.x + screenBox.width - 2, "Screenshot fills its crop despite global image rules");
      assert.ok(refBox.y > screenBox.y+screenBox.height, "Reference photo follows the actual planner");
      assert.ok(await page.getByText("Reference photograph, not a Sewsiness screen.").isVisible());
      const photo = page.locator("#app [data-editorial-photo]").first().locator("..");
      const top = await photo.evaluate(el => el.getBoundingClientRect().top + scrollY);
      const h = await photo.evaluate(el => el.getBoundingClientRect().height);
      const sample = async y => {
        await page.evaluate(v => scrollTo({ top: v, behavior: "instant" }), y);
        await page.waitForTimeout(120);
        return photo.evaluate(el => ({
          shift: parseFloat(el.style.getPropertyValue("--editorial-photo-shift")),
          scale: parseFloat(el.style.getPropertyValue("--editorial-photo-scale")),
          transform: getComputedStyle(el.querySelector("img")).transform,
        }));
      };
      const before = await sample(top - vh * .8);
      const after = await sample(top + h - vh * .14);
      assert.ok(after.shift - before.shift > 13, "Photo moves visibly with scrolling, not only a one-time fade");
      assert.notEqual(before.transform, after.transform);
      assert.ok(before.scale > 1.1 && after.scale > 1.1);
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      assert.ok(await page.evaluate(() => parseFloat(document.querySelector("[data-editorial-progress]").style.getPropertyValue("--editorial-scroll-progress")) > 0));
      await page.evaluate(() => scrollTo({ top: 0, behavior: "instant" }));
      await page.getByRole("button", { name: "Materials" }).click();
      assert.match(await page.locator("#atelier-image img").getAttribute("src"), /thread.webp/);
      await page.getByRole("button", { name: "Handwork" }).click();
      assert.match(await page.locator("#atelier-image img").getAttribute("src"), /hero.webp/);
      const heading = page.locator("#app h2").first();
      const headingTop = await heading.evaluate(el => el.getBoundingClientRect().top + scrollY);
      await page.evaluate(v => scrollTo({ top: v, behavior: "instant" }), headingTop - vh * .5);
      await page.waitForFunction(() => document.querySelector("#app h2").dataset.editorialEntered === "true");
      assert.equal(await heading.evaluate(el => getComputedStyle(el).animationDuration), "1.05s");
      console.log(width, "px: visible photo travel", (after.shift - before.shift).toFixed(1) + "%");
      await page.close();
    }
    for (const path of ["/academy", "/our-story", "/products/studio-systems"]) {
      const page = await browser.newPage({ viewport: { width: 390, height: 740 }, reducedMotion: "no-preference" });
      await page.goto(new URL(path, origin).href, { waitUntil: "domcontentloaded" });
      await page.waitForFunction(() => document.documentElement.dataset.sewEditorialScroll === "true");
      const photo = page.locator("[data-editorial-frame]").first();
      const top = await photo.evaluate(el => el.getBoundingClientRect().top + scrollY);
      await page.evaluate(v => scrollTo({ top: v, behavior: "instant" }), Math.max(0, top - 400));
      await page.waitForTimeout(120);
      assert.notEqual(await photo.evaluate(el => getComputedStyle(el.querySelector("img")).transform), "none");
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      console.log(path, "editorial motion passed");
      await page.close();
    }
    const reduced = await browser.newPage({ viewport: { width: 390, height: 740 }, reducedMotion: "reduce" });
    await reduced.goto(origin.href, { waitUntil: "load" });
    // Next streams public page content after the load event on slower CI hosts.
    // Wait for the actual heading to become visible before asserting static motion.
    await reduced.locator("h1").waitFor({ state: "visible", timeout: 15_000 });
    assert.ok(await reduced.evaluate(() => matchMedia("(prefers-reduced-motion: reduce)").matches));
    assert.equal(await reduced.locator("html").getAttribute("data-sew-editorial-scroll"), null);
    assert.equal(await reduced.locator("[data-editorial-frame] img").first().evaluate(el => getComputedStyle(el).transform), "none");
    assert.ok(await reduced.locator("h1").isVisible());
    console.log("Reduced-motion static presentation passed.");
    await reduced.close();
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
