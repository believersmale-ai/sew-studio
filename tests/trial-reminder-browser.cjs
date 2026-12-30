const assert = require("node:assert/strict");
const { chromium } = require("playwright");
const fs = require("node:fs"), path = require("node:path");
const base = new URL(process.env.TRIAL_TEST_URL);
assert.equal(base.hostname,"127.0.0.1");
assert.equal(base.port,"35693");
const fixtures = JSON.parse(fs.readFileSync(process.env.TRIAL_FIXTURE_FILE, "utf8"));
const capture = process.env.TRIAL_CAPTURE_DIR;
fs.mkdirSync(capture, { recursive: true });
(async () => {
  const browser = await chromium.launch({ headless: true, executablePath: process.env.STUDIO_TEST_CHROMIUM, args: ["--no-sandbox","--disable-dev-shm-usage"] });
  try {
    async function open(name, width, height) {
      const fixture = fixtures[name];
      const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 1, reducedMotion: "reduce", serviceWorkers: "block" });
      await context.addCookies([{ name: "sew_session", value: fixture.token, url: base.origin }]);
      const page = await context.newPage(), writes = [], errors = [], reminderRequests = [];
      page.on("pageerror", e => errors.push(e.message));
      page.on("request", req => { const path=new URL(req.url()).pathname; if (!["GET","HEAD"].includes(req.method())) writes.push(path); if (path==="/api/plan/trial-reminder") reminderRequests.push(req.method()); });
      await page.route("**/*", route => new URL(route.request().url()).origin === base.origin ? route.continue() : route.abort());
      page.setDefaultTimeout(45000);
      await page.goto(base.origin+"/app", { timeout:120000 });
      await page.locator("[data-workspace-header]").waitFor({ timeout:120000 });
      await page.evaluate(() => document.fonts.ready);
      await page.addStyleTag({ content:"nextjs-portal { display: none !important; }" });
      return { context, page, writes, errors, reminderRequests };
    }
    const screens = [["phone",390,844],["tablet",768,1024],["laptop",1440,900],["small",320,600],["lastDay",390,844]];
    for (const [name,width,height] of screens) {
      const {context,page,writes,errors,reminderRequests} = await open(name,width,height);
      try {
        const popup = page.getByRole("dialog", { name:"Your free trial ends soon" });
        await popup.waitFor({timeout:60000});
        assert.deepEqual(reminderRequests,["GET","POST"],"Only an eligible server check triggers a claim");
        assert.equal(await popup.getByText(name === "lastDay" ? "1 day left" : "14 days left",{exact:true}).count(),1);
        const rect = await popup.boundingBox();
        assert.ok(rect && rect.x >= 0 && rect.y >= 0 && rect.x + rect.width <= width + 1 && rect.y + rect.height <= height + 1, JSON.stringify(rect));
        assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth+1),true);
        for (const button of await popup.locator("button").all()) {
          const b=await button.boundingBox();assert.ok(b.height>=44,"44px minimum touch target");
        }
        // Keyboard navigation must stay inside the modal.
        await page.keyboard.press("Tab");
        assert.equal(await popup.evaluate(el => el.contains(document.activeElement)),true);
        await page.keyboard.press("Shift+Tab");
        assert.equal(await popup.evaluate(el => el.contains(document.activeElement)),true);
        await popup.getByRole("button",{name:"Upgrade plan",exact:true}).focus();
        await page.screenshot({path:path.join(capture,`${name}-eligible.png`),animations:"disabled"});
        if (name==="tablet") {
          await popup.getByRole("button",{name:"Upgrade plan",exact:true}).click();
          await popup.waitFor({state:"hidden"});
          await page.locator("[data-studio-view=settings]").waitFor();
          await page.getByRole("heading",{name:"Try everything, then choose your plan"}).waitFor();
          await page.screenshot({path:path.join(capture,"tablet-plan-navigation.png"),animations:"disabled"});
        } else if (name==="phone") {
          await page.keyboard.press("Escape");
          await popup.waitFor({state:"hidden"});
          assert.equal(await page.evaluate(()=>document.activeElement?.id==="studio-main"),true,"Focus returns to the workspace");
          const response = page.waitForResponse(r=>r.url().endsWith("/api/plan/trial-reminder")&&r.request().method()==="GET");
          await page.reload();
          assert.deepEqual(await (await response).json(),{eligible:false},"Reload does not repeat reminder");
          assert.deepEqual(reminderRequests,["GET","POST","GET"],"Already shown reminders do not write on reload");
          await page.locator("[data-workspace-header]").waitFor();
          assert.equal(await popup.isVisible(),false);
          await page.screenshot({path:path.join(capture,"phone-dismissed.png"),animations:"disabled"});
        } else {
          await popup.getByRole("button",{name:name==="small"?"Dismiss trial reminder":"Remind me later",exact:true}).click();
          await popup.waitFor({state:"hidden"});
        }
        assert.deepEqual(writes.filter(p=>!["/api/auth/studio-activity","/api/plan/trial-reminder"].includes(p)),[]);
        assert.deepEqual(errors,[]);
        console.log(name,"eligible popup, touch targets, accessible dismissal and navigation passed");
      } finally { await context.close(); }
    }
    for (const name of ["ineligible","expired","paid","staff","trainee"]) {
      const {context,page,writes,errors,reminderRequests} = await open(name,390,844);
      try {
        if (["ineligible","expired"].includes(name)) await page.waitForFunction(()=>performance.getEntriesByName(location.origin+"/api/plan/trial-reminder").length>0);
        else await page.waitForTimeout(1000);
        assert.equal(await page.locator("[data-trial-reminder]").count(),0);
        assert.deepEqual(reminderRequests,["ineligible","expired"].includes(name)?["GET"]:[],"Ineligible never claims; paid and nonowner never request");
        assert.ok(!writes.includes("/api/plan/trial-reminder"),"Ineligible account performs no reminder writes");
        if (name==="ineligible" || name==="staff") await page.screenshot({path:path.join(capture,`${name}-no-reminder.png`),animations:"disabled"});
        assert.deepEqual(errors,[]);
        console.log(name,"no reminder");
      } finally { await context.close(); }
    }
  }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
