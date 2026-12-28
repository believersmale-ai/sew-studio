// Create local, offline-capable artwork from the existing official assets.
// No network, account configuration, secrets or native release settings.
const { copyFileSync, mkdirSync } = require("node:fs");
const path = require("node:path");
const mobile = __dirname;
const publicDir = path.join(mobile, "..", "public");
for (const dir of ["www", "prototype", "assets"]) mkdirSync(path.join(mobile, dir), { recursive: true });
for (const shell of ["www", "prototype"]) {
  for (const [source, destination] of [
    ["atelier-login.jpg", "atelier-login.jpg"],
    ["icon-512.png", "brand-icon.png"],
    ["brand/sewsiness-wordmark.png", "brand-wordmark.png"],
    ["brand/sewsiness-mark.png", "brand-emblem.png"],
  ]) {
    copyFileSync(path.join(publicDir, source), path.join(mobile, shell, destination));
  }
}
// Easy mode: the Capacitor generator creates the native launch assets and
// adaptive icons from the same official Sewsiness icon on both platforms.
copyFileSync(path.join(publicDir, "icon-512.png"), path.join(mobile, "assets", "logo.png"));
