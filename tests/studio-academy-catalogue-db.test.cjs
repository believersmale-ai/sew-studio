// Actual route + isolated PostgreSQL. Never use production DATABASE_URL.
// CI starts an ephemeral postgres service specifically for this regression.
const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const fs = require("node:fs");
const { randomUUID } = require("node:crypto");
const ts = require("typescript");
const { Pool } = require("pg");

test("published online courses appear across studio types without leaking drafts or lesson content", async () => {
  const connectionString = process.env.STUDIO_CATALOGUE_TEST_DB;
  assert.ok(connectionString, "Set STUDIO_CATALOGUE_TEST_DB to the isolated test database");
  const url = new URL(connectionString);
  assert.ok(["127.0.0.1", "localhost"].includes(url.hostname) && url.pathname === "/studio_catalogue_test",
    "Refusing to test against a non-local or non-test database");
  const pool = new Pool({ connectionString });
  let tenant = null;
  const root = path.resolve(__dirname, "../src");
  const modules = new Map();
  function load(rel) {
    const file = path.join(root, rel.endsWith(".ts") ? rel : rel + ".ts");
    if (modules.has(file)) return modules.get(file).exports;
    const mod = { exports: {} }; modules.set(file, mod);
    const { outputText } = ts.transpileModule(fs.readFileSync(file, "utf8"), {
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true }
    });
    const inject = name => {
      if (name === "@/lib/db/session") return { getTenant: async () => tenant };
      if (name === "@/lib/db/pool") return { getPool: () => pool };
      if (name.startsWith("@/")) return load(name.slice(2));
      if (name.startsWith(".")) return load(path.relative(root, path.resolve(path.dirname(file), name)));
      return require(name);
    };
    new Function("require", "module", "exports", outputText)(inject, mod, mod.exports);
    return mod.exports;
  }
  const get = source => new Request("https://fixture.test/api/academy/studio-courses?source=" + source);
  try {
    // Minimal real schema for the read-only route: no application data or credentials.
    await pool.query(`
      create table public.academy_courses (
        id uuid primary key, slug text not null, title text not null, subtitle text,
        level text not null, category text, published boolean not null default false,
        sort_order integer not null, created_at timestamptz not null default now()
      );
      create table public.academy_lessons (
        id uuid primary key, course_id uuid references public.academy_courses(id),
        body text, quiz jsonb, media_id uuid
      );
      create table public.system_menu_settings (menu_key text primary key, enabled boolean not null);
      create table public.system_role_access (role text, menu_key text, can_view boolean, can_edit boolean);
    `);
    const titles = ["START", "RUN", "GROW", "Staff Work Tools", "UNPUBLISHED"];
    for (const [i, title] of titles.entries()) {
      const id = randomUUID();
      await pool.query("insert into public.academy_courses(id,slug,title,level,category,published,sort_order) values($1,$2,$3,'Beginner','Business',$4,$5)", [id, title.toLowerCase().replaceAll(" ","-"), title, i < 4, i]);
      await pool.query("insert into public.academy_lessons values($1,$2,'INSTRUCTOR_PRIVATE_CONTENT','{\"answers\":[1]}',$3)", [randomUUID(),id,randomUUID()]);
    }

    const route = load("app/api/academy/studio-courses/route");
    assert.equal((await route.GET(get("curriculum"))).status, 401);
    // Existing verified tenant identity and role, independent of Academy add-on, plan or studio type.
    const studios = [{ role: "madam", shopId: randomUUID() }, { role: "staff", shopId: randomUUID() },
      { role: "trainer", shopId: randomUUID() }, { role: "trainee", shopId: randomUUID() }];
    for (const member of studios) {
      tenant = { ...member, userId: randomUUID() };
      for (const source of ["curriculum","webinars"]) {
        const response = await route.GET(get(source));
        assert.equal(response.status, 200, await response.clone().text());
        assert.match(response.headers.get("cache-control"), /no-store/);
        const rows = await response.json();
        assert.deepEqual(rows.map(row=>row.title), titles.slice(0,4));
        assert.equal(rows[0].lessonCount, 1);
        assert.deepEqual(Object.keys(rows[0]).sort(), ["id","slug","title","subtitle","level","category","lessonCount"].sort());
        assert.doesNotMatch(JSON.stringify(rows), /UNPUBLISHED|INSTRUCTOR_PRIVATE_CONTENT|answers|media_id/);
      }
    }
    tenant = studios[0];
    assert.equal((await route.GET(get("not-a-learning-section"))).status,400);
    // An existing platform switch remains authoritative on its own section.
    await pool.query("insert into public.system_menu_settings values('curriculum',false)");
    assert.equal((await route.GET(get("curriculum"))).status,403);
    assert.equal((await route.GET(get("webinars"))).status,200);
    await pool.query("update public.system_menu_settings set enabled=true where menu_key='curriculum'");
    // Explicit role denial is respected on the server, not just the menu.
    await pool.query("insert into public.system_role_access values('staff','curriculum',false,false)");
    load("lib/role-access.server").invalidateRoleAccessCache();
    tenant = studios[1];
    assert.equal((await route.GET(get("curriculum"))).status,403);
    assert.equal((await route.GET(get("webinars"))).status,200);
    tenant = studios[0];
    // An admin publication/unpublication is visible on the very next catalogue read.
    await pool.query("update public.academy_courses set published=false where title='START'");
    await pool.query("update public.academy_courses set published=true where title='UNPUBLISHED'");
    assert.deepEqual((await (await route.GET(get("curriculum"))).json()).map(row=>row.title), ["RUN","GROW","Staff Work Tools","UNPUBLISHED"]);
    // Empty and database-error replies are distinct.
    await pool.query("update public.academy_courses set published=false");
    assert.deepEqual(await (await route.GET(get("curriculum"))).json(), []);
    await pool.query("drop table public.academy_lessons");
    assert.equal((await route.GET(get("curriculum"))).status,500);
  } finally {
    await pool.end();
  }
});
