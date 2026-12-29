// Route handlers run with an isolated administrator and throwaway database.
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const assert = require("node:assert/strict");
const ts = require("typescript");

function fixture(pool, adminId) {
  const modules = new Map();
  function load(file) {
    if (modules.has(file)) return modules.get(file).exports;
    const mod = { exports: {} };
    modules.set(file, mod);
    const code = fs.readFileSync(path.resolve(__dirname, "../src", file), "utf8");
    const { outputText } = ts.transpileModule(code, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS } });
    function inject(name) {
      if (name === "@/lib/db/session") return { getSystemAdminSession: async () => adminId ? { adminId } : null };
      if (name === "@/lib/db/pool") return { getPool: () => pool };
      if (name.startsWith("@/")) return load(name.slice(2) + ".ts");
      return require(name);
    }
    new Function("require", "module", "exports", outputText)(inject, mod, mod.exports);
    return mod.exports;
  }
  return { content: load("lib/website-content.ts"), nav: load("lib/site-navigation.ts"), api: load("app/api/admin/website-content/route.ts") };
}
const request = (body) => new Request("http://fixture.test/api/admin/website-content", { method: "PATCH", body: JSON.stringify(body) });

test("correct old measurement link and Inventory wording without altering unrelated owner content", () => {
  const { content: c } = fixture();
  const home = structuredClone(c.DEFAULT_WEBSITE_CONTENT.home);
  home.features[4].text = "A forecast of your studio.";
  home.productGroups[0].products[0].href = "https://selar.com/sep969m755";
  home.productGroups[0].products.push({ name: "Financial Must-Haves Checklist", href: "https://selar.com/sep969m755", price: "Free" });
  const resolved = c.resolveWebsiteContent({ home });
  assert.equal(resolved.home.features[4].text, "Know your fabric and stock.");
  assert.equal(resolved.home.productGroups[0].products[0].href, "https://selar.com/xd3v04g404");
  assert.equal(resolved.home.productGroups[0].products.at(-1).href, "https://selar.com/sep969m755");
  home.productGroups[0].products[0].href = "https://selar.com/custom";
  assert.equal(c.resolveWebsiteContent({ home }).home.productGroups[0].products[0].href, "https://selar.com/custom");
});

test("normalizes legacy homepage anchors without altering external and other-page links", () => {
  const { nav: c } = fixture();
  for (const [from, to] of [["#platform", "/#app"], ["/#resources", "/#products"], ["#contact", "/#contact"], ["/academy#live", "/academy#live"], ["https://example.test/#contact", "https://example.test/#contact"]]) {
    assert.equal(c.resolveSiteNavHref(from), to);
  }
});

test("product publishing rejects unauthenticated and invalid writes before opening a connection", async () => {
  const pool = { connect() { assert.fail("A rejected update must not access the database"); } };
  assert.equal((await fixture(pool).api.PATCH(request({}))).status, 401);
  const { api, content } = fixture(pool, "fixture-admin");
  const products = content.getWebsiteProducts(content.DEFAULT_WEBSITE_CONTENT.home);
  assert.equal((await api.PATCH(request({ ...products, seo: { title: "Not permitted" } }))).status, 400);
  products.productGroups = [{ title: "Invalid", products: [{ name: "Test", price: "Free", href: "javascript:alert(1)" }] }];
  assert.equal((await api.PATCH(request(products))).status, 400);
});

test("product publish persists to PostgreSQL, keeps unrelated content, and rolls back if audit fails", { skip: !(process.env.WEBSITE_TEST_DB || process.env.WEBSITE_TEST_PGLITE) }, async () => {
  const pool = process.env.WEBSITE_TEST_PGLITE
    ? await (async () => {
      const { PGlite } = require(process.env.WEBSITE_TEST_PGLITE);
      const db = await PGlite.create();
      return { exec: db.exec.bind(db), query: db.query.bind(db), end: db.close.bind(db), connect: async () => ({ query: db.query.bind(db), release() {} }) };
    })()
    : new (require("pg").Pool)({ connectionString: process.env.WEBSITE_TEST_DB });
  const adminId = "77b22e88-21f6-434a-b937-26cca40875f6";
  const { api, content } = fixture(pool, adminId);
  try {
    await pool.query("create table public.system_admins(id uuid primary key)");
    await pool.query("insert into public.system_admins(id) values ($1)", [adminId]);
    for (const file of ["018_platform_release_management.sql", "030_website_content.sql"]) {
      const sql = fs.readFileSync(path.resolve(__dirname, "../db/migrations", file), "utf8");
      if (process.env.WEBSITE_TEST_PGLITE) await pool.exec(sql);
      else await pool.query(sql);
    }
    await pool.query("update public.system_website_content set content = $1::jsonb", [JSON.stringify({ home: { heroHeadline: "Existing hero" }, story: { body: "Existing story" } })]);
    const products = structuredClone(content.getWebsiteProducts(content.DEFAULT_WEBSITE_CONTENT.home));
    products.productGroups[0].products[0].href = "https://selar.com/editor-test";
    const saved = await api.PATCH(request(products));
    assert.equal(saved.status, 200);
    const response = await api.GET();
    const loaded = (await response.json()).content;
    assert.equal(loaded.home.heroHeadline, "Existing hero");
    assert.equal(loaded.story.body, "Existing story");
    assert.equal(loaded.home.productGroups[0].products[0].href, "https://selar.com/editor-test");
    assert.equal(saved.headers.get("cache-control"), "no-store");
    const audit = await pool.query("select action from public.system_platform_audit_log");
    assert.deepEqual(audit.rows, [{ action: "website.updated" }]);
    await pool.query("alter table public.system_platform_audit_log add constraint fail_new_writes check (false) not valid");
    products.productGroups[0].products[0].href = "https://selar.com/should-not-publish";
    assert.equal((await api.PATCH(request(products))).status, 500);
    assert.equal((await (await api.GET()).json()).content.home.productGroups[0].products[0].href, "https://selar.com/editor-test");
  } finally {
    await pool.end();
  }
});

test("Studio entry ignores unsafe local and unknown addresses without changing valid links", () => {
  const { content } = fixture();
  const original = process.env.SEW_APP_URL;
  const site = { ...content.DEFAULT_WEBSITE_CONTENT.site };
  try {
    process.env.SEW_APP_URL = "https://localhost:8080";
    assert.equal(content.resolveStudioUrl({ ...site, studioUrl: "http://localhost:3000/studio", appUrl: "https://localhost:8080" }), "/app");
    assert.equal(content.resolveStudioUrl({ ...site, studioUrl: "//evil.invalid/path", appUrl: "https://evil.invalid" }), "/app");
    assert.equal(content.resolveStudioUrl({ ...site, studioUrl: "/studio", appUrl: "" }), "/studio");
    assert.equal(content.resolveStudioUrl({ ...site, studioUrl: "", appUrl: "https://www.sewsiness.com" }), "https://www.sewsiness.com/app");
    process.env.SEW_APP_URL = "https://www.sewsiness.com";
    assert.equal(content.resolveStudioUrl({ ...site, studioUrl: "/studio" }), "https://www.sewsiness.com/app");
  } finally {
    if (original === undefined) delete process.env.SEW_APP_URL;
    else process.env.SEW_APP_URL = original;
  }
});
