const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const ts = require("typescript");
const source = fs.readFileSync(path.join(__dirname, "../src/lib/academy/resource-presentation.ts"), "utf8");
const compiled = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS } });
const exportsFixture = {};
new Function("exports", compiled.outputText)(exportsFixture);
const { academyCoverImage, materialEmptyState, materialFailure } = exportsFixture;

test("access denial is different from service failure", () => {
  for (const code of [401, 403]) assert.equal(materialFailure(code), "restricted");
  for (const code of [404, 500, 503]) assert.equal(materialFailure(code), "unavailable");
});

test("empty material library messaging is specific to its access path", () => {
  assert.match(materialEmptyState("apprentice", false).title, /this programme/);
  assert.match(materialEmptyState("studio", false).description, /trainer library/);
  assert.match(materialEmptyState("session", false).description, /admitted/);
  for (const scope of ["apprentice", "studio", "session"]) {
    assert.equal(materialEmptyState(scope, true).title, "No matching resources");
  }
});

test("six published course identities use six distinct existing first-party covers", () => {
  const titles = ["START", "START Tools", "RUN", "RUN Tools", "GROW", "GROW Tools"];
  const covers = titles.map(title => academyCoverImage("course", title, "Same category"));
  assert.equal(new Set(covers).size, 6);
  for (const image of covers) assert.ok(fs.statSync(path.join(__dirname, "../public", image)).size > 0);
  assert.equal(academyCoverImage("course", "  gRoW   Tools "), covers[5]);
  assert.equal(academyCoverImage("course", "constructor"), "/site/thread.webp");
  assert.equal(academyCoverImage("template", "Example", "https://example.invalid/evil.webp"), "/site/thread.webp");
});
