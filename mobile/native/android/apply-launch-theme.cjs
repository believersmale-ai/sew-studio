// Capacitor asset generation supplies splash.png for older Android versions.
// Android's system splash (Android 12+) also needs the brand background.
// Scoped, idempotent change to the generated launch theme, not auth/UI code.
const fs = require("node:fs");
const path = require("node:path");
const file = process.argv[2] || path.resolve(__dirname, "../../android/app/src/main/res/values/styles.xml");
const source = fs.readFileSync(file, "utf8");
const launch = /(<style\s+name="AppTheme\.NoActionBarLaunch"[^>]*>)([\s\S]*?)(<\/style>)/;
const theme = {
  windowSplashScreenBackground: "#580F2B",
  windowSplashScreenAnimatedIcon: "@drawable/studio_launch_emblem",
  postSplashScreenTheme: "@style/AppTheme.NoActionBar",
};
if (!launch.test(source)) throw new Error("Generated Capacitor launch theme not found; review the new platform template.");
const next = source.replace(launch, (_, start, original, end) => {
  let body = original;
  for (const [name, value] of Object.entries(theme)) {
    const item = new RegExp(`<item\\s+name="${name}">[\\s\\S]*?<\\/item>`);
    const replacement = `<item name="${name}">${value}</item>`;
    body = item.test(body) ? body.replace(item, replacement) : body.trimEnd() + "\n        " + replacement + "\n    ";
  }
  return start + body + end;
});
if (next !== source) fs.writeFileSync(file, next);
