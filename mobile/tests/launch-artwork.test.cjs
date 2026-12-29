const { test } = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const path = require("node:path");
const { execFileSync } = require("node:child_process");
const dir = path.join(__dirname, "..");
test("native and offline launch shell bundle only official local artwork", () => {
  execFileSync(process.execPath, [path.join(dir, "prepare-launch-artwork.cjs")]);
  const publicDir = path.join(dir, "..", "public");
  const read = (...segments) => readFileSync(path.join(...segments));
  for (const shell of ["prototype", "www"]) {
    assert.deepEqual(read(dir, shell, "brand-wordmark.png"), read(publicDir, "brand", "sewsiness-wordmark.png"));
    assert.deepEqual(read(dir, shell, "brand-emblem.png"), read(publicDir, "brand", "sewsiness-mark.png"));
    assert.deepEqual(read(dir, shell, "brand-icon.png"), read(publicDir, "icon-512.png"));
    assert.deepEqual(read(dir, shell, "atelier-login.jpg"), read(publicDir, "atelier-login.jpg"));
  }
  assert.deepEqual(read(dir, "assets", "logo.png"), read(publicDir, "icon-512.png"));
  for (const file of ["index.html", "offline.html"]) {
    const html = read(dir, "www", file).toString();
    assert.match(html, /Sewsiness – Fashion Atelier Management/);
    assert.match(html, /Design · Manage · Grow/);
    assert.match(html, /src="brand-wordmark.png"/);
    assert.doesNotMatch(html, /https?:\/\//);
  }
  assert.match(read(dir, "www", "startup.css").toString(), /prefers-reduced-motion/);
});

test("Android system splash theme is scoped and idempotent", () => {
  const { mkdtempSync, writeFileSync, rmSync } = require("node:fs");
  const tmp = mkdtempSync(path.join(require("node:os").tmpdir(), "launch-theme-"));
  try {
    const file = path.join(tmp, "styles.xml");
    writeFileSync(file, '<resources><style name="Other"><item name="colorAccent">#FFFFFF</item></style>\n<style name="AppTheme.NoActionBarLaunch" parent="Theme.SplashScreen">\n    <item name="android:background">@drawable/splash</item>\n</style></resources>');
    const apply = () => execFileSync(process.execPath, [path.join(dir, "native/android/apply-launch-theme.cjs"), file]);
    apply();
    const changed = readFileSync(file, "utf8");
    assert.match(changed, /<item name="windowSplashScreenBackground">#FAF4EA<\/item>/);
    assert.match(changed, /<item name="windowSplashScreenAnimatedIcon">@drawable\/studio_launch_emblem<\/item>/);
    assert.match(changed, /<item name="postSplashScreenTheme">@style\/AppTheme\.NoActionBar<\/item>/);
    assert.match(changed, /<item name="android:background">@drawable\/splash<\/item>/);
    assert.match(changed, /<style name="Other"><item name="colorAccent">#FFFFFF<\/item><\/style>/);
    apply();
    assert.equal(readFileSync(file, "utf8"), changed);
  } finally { rmSync(tmp, { recursive: true, force: true }); }
});

test("refined bitmap preserves dimensions and brand backdrop; transparent modern emblem", async () => {
  const sharp = require("sharp");
  const fs = require("node:fs");
  const { emblem, refine } = require("../native/refine-launch-artwork.cjs");
  const tmp = fs.mkdtempSync(path.join(require("node:os").tmpdir(), "launch-bitmap-"));
  try {
    const file = path.join(tmp, "splash.png");
    await sharp({create:{width:390,height:844,channels:4,background:"#ffffff"}}).png().toFile(file);
    await refine(file);
    const {data,info} = await sharp(file).raw().toBuffer({resolveWithObject:true});
    assert.equal(info.width,390);
    assert.equal(info.height,844);
    assert.deepEqual([...data.subarray(0,4)], [250,244,234,255]);
    assert.deepEqual([...data.subarray(data.length-4)], [250,244,234,255]);
    const mark = await sharp(await emblem(256)).raw().toBuffer({resolveWithObject:true});
    assert.equal(mark.data[3],0);
    assert.ok(mark.data[(128*256+128)*4+3] > 200);
  } finally {fs.rmSync(tmp,{recursive:true,force:true});}
});
