"use strict";
const fs=require("node:fs"),path=require("node:path"),assert=require("node:assert/strict");
const dest=path.join(__dirname,"app"), mobile=path.join(__dirname,"..","mobile","prototype"),root=path.join(__dirname,"..","public");
fs.mkdirSync(dest,{recursive:true});
const assets=["index.html","auth-ui.js","startup.js","startup.css","device-session.js","session-client.js","secure-session.js","workspace-model.js","platform.js","offline-ui.js","session-idle.js","operational-ui.js"];
for(const name of assets){fs.copyFileSync(path.join(mobile,name),path.join(dest,name));}
for(const [name,source] of [["atelier-login.jpg","atelier-login.jpg"],["brand-icon.png","icon-512.png"],["brand-wordmark.png","brand/sewsiness-wordmark.png"]])fs.copyFileSync(path.join(root,source),path.join(dest,name));
let html=fs.readFileSync(path.join(dest,"index.html"),"utf8");
assert.ok(html.includes("connect-src https://www.sewsiness.com"));
html=html.replace("connect-src https://www.sewsiness.com","connect-src 'none'");
fs.writeFileSync(path.join(dest,"index.html"),html);
console.log("Prepared shared local studio renderer: desktop review has no external network access.");
