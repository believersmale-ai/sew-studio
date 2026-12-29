import { cpSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

const mobile = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const original = "https://www.sewsiness.com";
const pilot = "https://pilot.sewsiness.com";
const output = path.join(mobile, "pilot-client");
mkdirSync(output, { recursive: true });
for (const name of ["index.html","startup.css","startup.js","auth-ui.js","device-session.js","secure-session.js","session-client.js","offline-ui.js","operational-ui.js","platform.js","session-idle.js","workspace-model.js"]) {
  const source = readFileSync(path.join(mobile, "prototype", name), "utf8");
  writeFileSync(path.join(output, name), source.replaceAll(original, pilot));
}
cpSync(path.resolve(mobile, "../public/atelier-login.jpg"), path.join(output,"atelier-login.jpg"));
cpSync(path.resolve(mobile, "../public/icon-512.png"), path.join(output,"brand-icon.png"));
cpSync(path.resolve(mobile, "../public/brand/sewsiness-wordmark.png"), path.join(output,"brand-wordmark.png"));
cpSync(path.resolve(mobile, "../public/brand/sewsiness-mark.png"), path.join(output,"brand-emblem.png"));
