// Verify what Capacitor actually generated, not just desired versions.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const base = path.join(__dirname, "android");
const vars = fs.readFileSync(path.join(base, "variables.gradle"),"utf8");
function sdk(n) {
  const match = vars.match(new RegExp("^\\s*" + n + "\\s*=\\s*(\\d+)\\s*$","m"));
  assert.ok(match, n + " missing");
  return Number(match[1]);
}
assert.equal(sdk("compileSdkVersion"),36,"Compile target must be Android 16");
assert.equal(sdk("targetSdkVersion"),36,"Target must be Android 16");
assert.ok(sdk("minSdkVersion") >= 24);
const generated = JSON.parse(fs.readFileSync(path.join(base, "app/src/main/assets/capacitor.config.json"),"utf8"));
assert.equal(generated.appId,"com.sewsiness.app");
assert.equal(generated.webDir,"prototype");
assert.equal(generated.server?.url,undefined,"No remote WebView is allowed in this candidate");
assert.deepEqual(generated.server?.allowNavigation,[]);
assert.equal(generated.android?.allowMixedContent,false);
const bundled = path.join(base,"app/src/main/assets/public");
for (const file of ["index.html","startup.css","startup.js","auth-ui.js","brand-icon.png"]) assert.ok(fs.statSync(path.join(bundled,file)).size > 0, file + " missing");
const appDir = path.join(base,"app/src/main/java/com/sewsiness/app");
for (const file of ["MainActivity.java","SecureSessionPlugin.java","BiometricCipher.java"]) assert.ok(fs.statSync(path.join(appDir,file)).size > 0,file + " missing");
assert.match(fs.readFileSync(path.join(appDir,"MainActivity.java"),"utf8"),/registerPlugin\(SecureSessionPlugin\.class\)/);
assert.match(fs.readFileSync(path.join(base,"app/src/main/AndroidManifest.xml"),"utf8"),/android\.permission\.USE_BIOMETRIC/);
console.log("Generated compileSdk=36, targetSdk=36; local assets and secure-storage bridge verified.");
