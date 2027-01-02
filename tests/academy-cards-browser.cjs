const { dismissSeasonalGreeting } = require("./fixture-dismiss-new-year.cjs");
// Synthetic, authenticated Studio view. No production accounts, enrolment or writes.
const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const path = require("node:path");
const { chromium } = require("playwright");

const base = new URL(process.env.STUDIO_TEST_URL || "http://127.0.0.1:3240");
assert.ok(["127.0.0.1", "localhost", "[::1]"].includes(base.hostname));

const workshops = [
  { id: "one", slug: "sample-measurement", title: "Sample measurement workshop", subtitle: "A sample description for layout testing.", level: "Introductory", category: "Measurement", lessonCount: 1 },
  { id: "two", slug: "sample-business", title: "Sample business workshop", subtitle: "Another sample description for layout testing.", level: "Intermediate", category: "Business", lessonCount: 3 },
];
const outlines = [
  { id: "alpha", kind: "template", name: "Sample sewing template", level: "Introductory", durationWeeks: 2, description: "Sample outline for layout testing.", units: [{ title: "Example learning outcome", outcomes: "Example text for preview only." }] },
  { id: "beta", kind: "template", name: "Sample adaptable template", level: "Introductory", durationWeeks: 4, description: null, units: [] },
];

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.STUDIO_TEST_CHROMIUM || undefined });
  try {
    for (const width of [390, 768, 1440]) {
      const mobile = width < 1024;
      const page = await browser.newPage({ viewport: { width, height: 900 }, reducedMotion: "reduce", serviceWorkers: "block" });await dismissSeasonalGreeting(page);
      try {
        const { origin } = base;
        const enabled = { dashboard: true, curriculum: true, webinars: true };
        const user = { id: "owner", role: "madam", fullName: "Example Owner", email: "owner@example.invalid", shopId: "fixture", shop: { id: "fixture", name: "Example Atelier", currency: "GHS", plan: "enterprise" } };
        const access = Object.fromEntries(Object.keys(enabled).map(key => [key, { view: true, edit: true }]));
        const fixtures = {
          "/api/auth/me": { user },
          "/api/menu-settings": { enabled, modes: { curriculum: "academy-outline" } },
          "/api/role-access": { role: "madam", access },
          "/api/platform-settings": {},
          "/api/settings": { currency: "GHS" },
          "/api/dashboard": { orders: [], payments: [], fittings: [], tasks: [], users: [], customers: [], settings: { currency: "GHS" } },
          "/api/academy/studio-courses": workshops,
          "/api/academy/curriculum-outlines": outlines,
          "/api/plan/academy-request": { enabled: false, status: null },
        };
        await page.route("**/*", async route => {
          const request = route.request();
          const url = new URL(request.url());
          if (url.origin !== origin || !["GET","HEAD"].includes(request.method())) return route.abort();
          if (!url.pathname.startsWith("/api/")) return route.continue();
          return route.fulfill({ json: fixtures[url.pathname] ?? [] });
        });
        await page.goto(new URL("/app", base).href);
        await page.locator("[data-workspace-header]").getByRole("heading", { name: "Dashboard", exact: true }).waitFor();
        if (mobile) await page.getByRole("button", { name: "Workspace menu", exact: true }).click();
        const nav = page.getByRole("navigation", { name: mobile ? "Workspace destinations" : "Primary", exact: true });
        await nav.getByRole("button", { name: "Curriculum", exact: true }).click();
        const cards = page.locator("[data-academy-card]");
        await cards.nth(1).waitFor();
        assert.deepEqual(await cards.getByRole("heading").allTextContents(), outlines.map(x=>x.name));
        await page.waitForFunction(() => {
          const images = Array.from(document.querySelectorAll("[data-academy-card] img"));
          return images.length === 2 && images.every(img => img.complete && img.naturalWidth > 0);
        });
        assert.equal(await page.getByText("Sample measurement workshop").count(),0);
        assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), "no horizontal page overflow");
        assert.ok(await cards.nth(1).evaluate(el => (el.offsetTop === el.parentElement.firstElementChild.offsetTop) === (el.parentElement.clientWidth >= 540)));
        const previewDir = process.env.STUDIO_TEST_ACADEMY_PREVIEW_DIR;
        if (previewDir) {
          await fs.mkdir(previewDir, { recursive: true });
          await page.screenshot({ fullPage: true, path: path.join(previewDir, `academy-${width}.png`) });
        }
        const outline = cards.getByRole("button", { name: "View outline: Sample sewing template", exact: true });
        await outline.focus();
        await page.keyboard.press("Enter");
        await page.getByText("Example learning outcome", { exact: true }).waitFor();
        assert.equal(await page.evaluate(() => document.activeElement?.textContent), "Sample sewing template");
        await page.getByRole("button", { name: "All programme outlines", exact: true }).click();
        await cards.nth(1).waitFor();
        assert.equal(await page.evaluate(() => document.activeElement?.id), "academy-outline-grid");
        fixtures["/api/menu-settings"].modes.curriculum="available";
        const programme={id:"studio-programme",scope:"studio",name:"Bespoke tailoring apprenticeship",level:"Foundation",durationWeeks:24,description:"Studio-created practical programme",units:[{id:"unit-one",title:"Machine control",order:0,nominalHours:12,learningOutcomes:"Practise safe machine control",assessmentCriteria:"Demonstrate a clean seam",programId:"studio-programme"}],_count:{trainees:1}};
        fixtures["/api/training-programs"]=[programme];
        fixtures["/api/academy/curriculum-templates"]=[{id:"template",name:"Sewing apprenticeship",level:"Foundation",durationWeeks:24,description:"Adapt a suggested curriculum to your studio.",units:[{title:"Workshop safety",outcomes:"Prepare the workspace",criteria:"Demonstrate safe operation"}]}];
        fixtures["/api/users"]=[{id:"learner",role:"trainee",fullName:"Sample apprentice",programId:programme.id}];
        await page.reload();
        await page.locator("[data-workspace-header]").getByRole("heading",{name:"Dashboard",exact:true}).waitFor();
        if(mobile)await page.getByRole("button",{name:"Workspace menu",exact:true}).click();
        await page.getByRole("navigation",{name:mobile?"Workspace destinations":"Primary",exact:true}).getByRole("button",{name:"Curriculum",exact:true}).click();
        await page.getByRole("button",{name:"New studio programme"}).waitFor();
        await page.getByText(programme.name,{exact:true}).waitFor();
        assert.equal(await page.getByText("Sample measurement workshop").count(),0);
        if(previewDir)await page.screenshot({fullPage:true,path:path.join(previewDir,`studio-apprenticeship-${width}.png`)});
        console.log(`${width}px: template cards, absent Academy courses, images and keyboard outline verified`);
      } finally { await page.close(); }
    }
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
