"use strict";
const {app,BrowserWindow,protocol,ipcMain,session}=require("electron");
const fs=require("node:fs/promises");
const path=require("node:path");
const {createFixture}=require("./fixture.cjs");
const {createOffline}=require("./offline.cjs");
const origin="sewsiness://app",entry=origin+"/index.html";
const files=new Map(Object.entries({"index.html":"text/html","auth-ui.js":"text/javascript","device-session.js":"text/javascript","session-client.js":"text/javascript","secure-session.js":"text/javascript","workspace-model.js":"text/javascript","startup.js":"text/javascript","platform.js":"text/javascript","offline-ui.js":"text/javascript","session-idle.js":"text/javascript","operational-ui.js":"text/javascript","startup.css":"text/css","atelier-login.jpg":"image/jpeg","brand-icon.png":"image/png","brand-wordmark.png":"image/png"}));
protocol.registerSchemesAsPrivileged([{scheme:"sewsiness",privileges:{standard:true,secure:true,supportFetchAPI:true,corsEnabled:true}}]);
const fixture=createFixture();
const offline=createOffline(fixture);
let win;let preserveOnIdleLock=false;
function authorised(event){
 return !!win&&!win.isDestroyed()&&event.sender===win.webContents&&event.senderFrame===win.webContents.mainFrame&&event.senderFrame.url===entry;
}
function handle(name,action){
 ipcMain.handle("review:"+name,(event,value)=>{
  if(!authorised(event))throw Error("Restricted review bridge");
  // Bounded inputs only; fixture and draft domain enforce exact schemas.
  if(value!==undefined&&JSON.stringify(value).length>16384)throw Error("Input too large");
  return action(value);
 });
}
app.whenReady().then(async()=>{
 await protocol.handle("sewsiness",async request=>{
   const url=new URL(request.url);
   const file=url.pathname==="/"?"index.html":url.pathname.slice(1);
   if(url.hostname!=="app"||url.search||url.hash||request.method!=="GET"||!files.has(file))return new Response(null,{status:404});
   const bytes=await fs.readFile(path.join(__dirname,"app",file));
   return new Response(bytes,{headers:{"Content-Type":files.get(file),"Cache-Control":"no-store","X-Content-Type-Options":"nosniff","Content-Security-Policy":"default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self'; connect-src 'none'; base-uri 'none'; frame-src 'none'; form-action 'none'; frame-ancestors 'none'"}});
 });
 session.defaultSession.setPermissionRequestHandler((_webContents,_permission,callback)=>callback(false));
 session.defaultSession.setPermissionCheckHandler(()=>false);
 // No remote web view, no network transport, no actual account access in this review build.
 session.defaultSession.webRequest.onBeforeRequest({urls:["<all_urls>"]},(details,callback)=>callback({cancel:!details.url.startsWith(origin+"/")}));
 handle("reconnect-demo",()=>fixture.setOnline(true));
 handle("prepare-idle-lock",()=>{if(!fixture.isAuthorized())throw Error("Sign in required");preserveOnIdleLock=true;return {};});
 handle("request",input=>{const response=fixture.request(input);if(input?.endpoint==="logout"){if(!preserveOnIdleLock)offline.clear();preserveOnIdleLock=false;}return response;});handle("session-read",fixture.read);handle("session-write",fixture.write);handle("session-clear",fixture.clear);
 handle("draft-list",offline.list);handle("draft-add",offline.add);handle("draft-sync",offline.sync);handle("draft-resolve",offline.resolve);handle("draft-conflict",offline.stageConflict);
 handle("is-online",()=>{if(!fixture.isAuthorized())throw Error("Sign in required");return fixture.isOnline();});handle("set-online",value=>{if(!fixture.isAuthorized())throw Error("Sign in required");return fixture.setOnline(value);});
 function open(){
  win=new BrowserWindow({width:1320,height:900,minWidth:360,minHeight:640,title:"Sewsiness — Review",
    icon:path.join(__dirname,"app","brand-icon.png"),show:false,backgroundColor:"#f7f5f4",
    webPreferences:{preload:path.join(__dirname,"preload.cjs"),nodeIntegration:false,contextIsolation:true,sandbox:true,webSecurity:true,allowRunningInsecureContent:false,webviewTag:false,devTools:false,spellcheck:false}});
  win.webContents.setWindowOpenHandler(()=>({action:"deny"}));
  win.webContents.on("will-navigate",(event,url)=>{if(url!==entry)event.preventDefault();});
  win.webContents.on("will-redirect",event=>event.preventDefault());
  win.webContents.on("will-attach-webview",event=>event.preventDefault());
  win.once("ready-to-show",()=>win.show());
  win.on("closed",()=>{fixture.revoke();offline.clear();preserveOnIdleLock=false;win=null;});
  win.loadURL(entry);
 }
 open();
 app.on("activate",()=>{if(!win)open();});
});
app.on("window-all-closed",()=>{if(process.platform!=="darwin")app.quit();});
