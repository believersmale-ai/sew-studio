const { dismissSeasonalGreeting } = require("./fixture-dismiss-new-year.cjs");
// Local public pages only; no checkout, sign-in or contact actions are sent.
const assert = require("node:assert/strict");
const { chromium } = require("playwright");
const base = new URL(process.env.COMPACT_FOOTER_URL || "http://127.0.0.1:3100");
assert.ok(["127.0.0.1", "localhost", "[::1]"].includes(base.hostname));

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.COMPACT_FOOTER_CHROMIUM || undefined });
  try {
    for (const width of [320, 390, 640, 1280]) {
      const page = await browser.newPage({ viewport:{width,height:850}, reducedMotion:"reduce", serviceWorkers:"block" });await dismissSeasonalGreeting(page);
      page.setDefaultTimeout(15_000);
      try {
        await page.route("**/*", route => {
          const req=route.request();
          return new URL(req.url()).origin === base.origin && ["GET","HEAD"].includes(req.method()) ? route.continue() : route.abort();
        });
        const paths=width===390 ? ["/","/academy","/ready-to-wear","/terms"] : ["/"];
        for (const path of paths) {
          const result=await page.goto(new URL(path,base).href);
          assert.ok(result?.ok(),`Public page unavailable: ${path}`);
          const footer=page.getByRole("contentinfo");
          await footer.waitFor();
          assert.ok(await footer.evaluate(el=>el.scrollWidth<=el.clientWidth+1),"Footer must not overflow horizontally");
          for (const [name,href] of [["Privacy","/privacy"],["Terms","/terms"],["Track my order","/ready-to-wear/track"]]) {
            assert.equal(await footer.getByRole("link",{name,exact:true}).getAttribute("href"),href);
          }
          assert.match(await footer.getByRole("link",{name:/^Sign in$|^Enter your studio$/i}).getAttribute("href"),/\/app$/);
          const credit=footer.locator("[data-developer-credit]:visible");
          await credit.getByText("BMLE Tech",{exact:true}).waitFor();
          const legal=footer.getByRole("navigation",{name:"Legal links"});
          const [creditBox,legalBox]=await Promise.all([credit.boundingBox(),legal.boundingBox()]);
          assert.ok(creditBox && legalBox && creditBox.y>=legalBox.y+legalBox.height-1,"Developer credit must have its own row below the legal links");
          assert.ok(await credit.evaluate(el=>el.scrollWidth<=el.clientWidth+1),"Developer row must not overflow");
          const explore=footer.getByRole("navigation",{name:"Footer navigation"});
          if(width<640){
            const bounds=await footer.boundingBox();
            assert.ok(bounds && bounds.height<=300,`Closed mobile footer must fit within 300px; got ${bounds?.height}`);
            assert.equal(await explore.count(),0,"Explore is tucked away by default");
            assert.match(await footer.getByRole("link",{name:"WhatsApp",exact:true}).getAttribute("href"),/^https?:\/\//);
            if (width===390 && path==="/" && process.env.COMPACT_FOOTER_SCREENSHOT) {
              await footer.scrollIntoViewIfNeeded();
              await footer.locator("img:visible").evaluate(el=>el.decode());
              await footer.screenshot({path:process.env.COMPACT_FOOTER_SCREENSHOT,animations:"disabled"});
            }
            await footer.locator("summary").filter({hasText:"Explore"}).press("Enter");
            assert.equal(await explore.getByRole("link",{name:"Resources",exact:true}).getAttribute("href"),"/#products");
            await explore.getByRole("link",{name:"Verify certificate",exact:true}).waitFor();
            await footer.locator("summary").filter({hasText:"Contact"}).press("Enter");
            await footer.getByRole("link",{name:"WhatsApp community",exact:true}).waitFor();
            await footer.locator("a[href^='mailto:']:visible").first().waitFor();
            await footer.locator("summary").filter({hasText:"Contact"}).press("Enter");
            assert.equal(await footer.getByRole("link",{name:"WhatsApp community",exact:true}).count(),0);
            console.log(`${width}px ${path}: ${bounds.height}px closed, links and keyboard menus passed`);
          } else {
            await footer.getByRole("heading",{name:"Get in touch"}).waitFor();
            assert.equal(await explore.getByRole("link",{name:"Resources",exact:true}).getAttribute("href"),"/#products");
            console.log(`${width}px: desktop sections still displayed`);
          }
        }
      } finally { await page.close(); }
    }
  } finally { await browser.close(); }
})().catch(error=>{console.error(error);process.exitCode=1});
