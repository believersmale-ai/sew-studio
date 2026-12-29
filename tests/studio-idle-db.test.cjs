// Run only on an explicitly named, disposable localhost database.
const assert = require("node:assert/strict");
const { createHash, randomUUID } = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");
const ts = require("typescript");
const { Pool } = require("pg");
const files = new Map();

function load(file, pool) {
  if (files.has(file)) return files.get(file);
  const exports = {};
  files.set(file, exports);
  const { outputText } = ts.transpileModule(fs.readFileSync(file, "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  });
  new Function("require", "exports", outputText)(name => {
    if (name === "./pool") return { getPool: () => pool };
    if (name === "../mailer") return {};
    if (name.startsWith(".")) return load(path.resolve(path.dirname(file), name + ".ts"), pool);
    return require(name);
  }, exports);
  return exports;
}

async function main() {
  const url = new URL(process.env.STUDIO_IDLE_TEST_DB ?? "");
  if (url.hostname !== "127.0.0.1" || url.pathname !== "/studio_idle_test") {
    throw new Error("Use an explicit disposable local database.");
  }
  const db = new Pool({ connectionString: url.toString() });
  try {
    const { migrate } = await import("../scripts/migrate.mjs");
    await migrate(url.toString(), () => {});
    const { AuthApi, SESSION_COOKIE } = load(path.resolve(__dirname, "../src/lib/db/auth.ts"), db);
    const { STUDIO_SERVER_IDLE_SECONDS } = load(path.resolve(__dirname, "../src/lib/studio-idle.ts"), db);
    const id = randomUUID();
    const otherDevice = randomUUID();
    const inactiveDevice = randomUUID();
    const digest = (token) => createHash("sha256").update(token).digest("hex");
    const cookie = (value) => new AuthApi({
      get: name => name === SESSION_COOKIE ? value : undefined,
      set: () => { throw new Error("Unexpected cookie write"); },
      delete: () => {},
    });
    const activity = async (token) => (await db.query(
      "select studio_activity_at from private.sessions where token_hash=$1", [digest(token)]
    )).rows[0]?.studio_activity_at;
    const age = (token, seconds) => db.query(
      "update private.sessions set studio_activity_at=now()-make_interval(secs => $2) where token_hash=$1",
      [digest(token), seconds]
    );

    await db.query("insert into auth.users(id,email) values($1,$2)", [id, id + "@example.invalid"]);
    try {
      for (const token of [otherDevice, inactiveDevice]) {
        await db.query(
          "insert into private.sessions(token_hash,user_id,expires_at) values($1,$2,now()+interval '1 day')",
          [digest(token), id]
        );
      }
      const studio = cookie(inactiveDevice), device = cookie(otherDevice);
      assert.equal((await studio.lookup())?.id, id);
      assert.equal(await activity(inactiveDevice), null, "Ordinary calls never start idle tracking");
      assert.equal(await studio.markStudioActivity(false), true);
      await age(inactiveDevice, 100);
      const previous = await activity(inactiveDevice);
      assert.equal(await studio.markStudioActivity(false), true);
      assert.deepEqual(await activity(inactiveDevice), previous, "Reopening isn't interaction");
      assert.equal(await studio.markStudioActivity(true), true);
      assert.ok(await activity(inactiveDevice) > previous, "Real activity resets the deadline");

      await age(inactiveDevice, STUDIO_SERVER_IDLE_SECONDS - 5);
      assert.equal((await studio.lookup())?.id, id);
      await age(inactiveDevice, STUDIO_SERVER_IDLE_SECONDS + 1);
      assert.equal(await studio.lookup(), null);
      assert.equal(await studio.lookupActiveShopId(), null);
      assert.equal(await studio.markStudioActivity(true), false, "Expired session cannot be revived");
      assert.equal(await studio.markStudioActivity(false), false);
      assert.equal((await device.lookup())?.id, id, "Other device remains signed in");
      await studio.signOut();
      assert.equal(await activity(inactiveDevice), undefined, "Logout deletes only this session");
      assert.equal((await device.lookup())?.id, id);
      console.log("Studio idle database checks passed.");
    } finally {
      await db.query("delete from auth.users where id=$1", [id]);
    }
  } finally { await db.end(); }
}

main().catch(error => { console.error(error); process.exitCode = 1; });
