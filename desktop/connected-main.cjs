"use strict";
// Candidate separate entrypoint. Excluded from the unsigned review bundles.
// The signed release process must approve this entry in source, verify platform
// signature, ASAR integrity and a signed update manifest. There is currently no
// approved signed build; a runtime environment flag cannot change this gate.
const APPROVED_SIGNED_BUILD=false;
const {app,BrowserWindow,protocol,session,ipcMain,safeStorage}=require("electron");
const {createConnectedCandidate}=require("./connected.cjs");
const {registerConnectedHandlers}=require("./connected-runtime.cjs");
const fs=require("node:fs/promises"),path=require("node:path");
if(!APPROVED_SIGNED_BUILD||!app.isPackaged)throw Error("Connected desktop release not approved");
const origin="sewsiness://app",entry=origin+"/index.html";
const files=new Map(Object.entries({"index.html":"text/html","auth-ui.js":"text/javascript","device-session.js":"text/javascript","session-client.js":"text/javascript","secure-session.js":"text/javascript","workspace-model.js":"text/javascript","startup.js":"text/javascript","platform.js":"text/javascript","operational-ui.js":"text/javascript","offline-ui.js":"text/javascript","session-idle.js":"text/javascript","startup.css":"text/css","atelier-login.jpg":"image/jpeg","brand-icon.png":"image/png","brand-wordmark.png":"image/png"}));
protocol.registerSchemesAsPrivileged([{scheme:"sewsiness",privileges:{standard:true,secure:true,supportFetchAPI:true,corsEnabled:true}}]);
let win;
app.whenReady().then(async()=>{
 const services=createConnectedCandidate({safeStorage,baseDirectory:app.getPath("userData"),platform:process.platform,fetchImpl:globalThis.fetch});
 // The renderer cannot fetch remote URLs. HTTPS communication is restricted
 // to the isolated main-process canonical API transport.
 await protocol.handle("sewsiness",async request=>{
  const url=new URL(request.url),file=url.pathname==="/"?"index.html":url.pathname.slice(1);
  if(url.hostname!=="app"||url.search||url.hash||request.method!=="GET"||!files.has(file))return new Response(null,{status:404});
  return new Response(await fs.readFile(path.join(__dirname,"app",file)),{headers:{"Content-Type":files.get(file),"Cache-Control":"no-store","X-Content-Type-Options":"nosniff","Content-Security-Policy":"default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self'; connect-src 'none'; base-uri 'none'; frame-src 'none'; form-action 'none'; frame-ancestors 'none'"}});
 });
 session.defaultSession.setPermissionRequestHandler((_wc,_permission,callback)=>callback(false));
 session.defaultSession.setPermissionCheckHandler(()=>false);
 session.defaultSession.webRequest.onBeforeRequest({urls:["<all_urls>"]},(details,callback)=>callback({cancel:!details.url.startsWith(origin+"/")}));
 registerConnectedHandlers({ipcMain,authorised:event=>!!win&&!win.isDestroyed()&&event.sender===win.webContents&&event.senderFrame===win.webContents.mainFrame&&event.senderFrame.url===entry,...services});
 function open(){
  win=new BrowserWindow({width:1320,height:900,minWidth:360,minHeight:640,title:"Sewsiness",show:false,
   icon:path.join(__dirname,"app","brand-icon.png"),backgroundColor:"#f7f5f4",webPreferences:{preload:path.join(__dirname,"connected-preload.cjs"),nodeIntegration:false,contextIsolation:true,sandbox:true,webSecurity:true,allowRunningInsecureContent:false,webviewTag:false,devTools:false,spellcheck:false}});
  win.webContents.setWindowOpenHandler(()=>({action:"deny"}));
  win.webContents.on("will-navigate",(e,url)=>{if(url!==entry)e.preventDefault();});
  win.webContents.on("will-redirect",e=>e.preventDefault());win.webContents.on("will-attach-webview",e=>e.preventDefault());
  win.once("ready-to-show",()=>win.show());win.on("closed",()=>{win=null;});win.loadURL(entry);
 }
 open();app.on("activate",()=>{if(!win)open();});
});
app.on("window-all-closed",()=>{if(process.platform!=="darwin")app.quit();});
