/** Development wrapper for the dedicated Sewsiness application. */
const bundled = process.env.SEW_NATIVE_PROTOTYPE === "1";
const raw = (process.env.APP_URL || "").trim();
let url;
try { url = new URL(raw); } catch { throw new Error("APP_URL must be the dedicated application HTTPS origin"); }
if (url.protocol !== "https:" || url.username || url.password || url.search || url.hash || !["/", "/studio", "/studio/", "/app", "/app/"].includes(url.pathname)) {
  throw new Error("APP_URL must be an HTTPS application origin or /app or /studio entry without credentials, query or fragment");
}
if (process.env.SEW_NATIVE_RELEASE === "1") {
  throw new Error("Production native releases require a reviewed bundled shell; remote WebView development mode is not approved.");
}
url.pathname = "/app";
module.exports = {
  appId: "com.sewsiness.app",
  appName: "Sewsiness",
  webDir: bundled ? "prototype" : "www",
  backgroundColor: "#580F2B",
  server: {
    ...(bundled ? {} : { url: url.href }),
    androidScheme: "https",
    // Do not grant additional navigation origins access to the native bridge.
    allowNavigation: [],
    errorPath: "offline.html",
  },
  android: { allowMixedContent: false },
};
