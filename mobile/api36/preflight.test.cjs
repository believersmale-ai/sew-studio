const assert=require("node:assert/strict");
const test=require("node:test");
const fs=require("node:fs");
const path=require("node:path");
const {spawnSync}=require("node:child_process");
const config=path.resolve(__dirname,"../capacitor.config.js");
const env={...process.env,APP_URL:"https://www.sewsiness.com/app"};
const readConfig=(prototype,release)=>spawnSync(process.execPath,["-e","console.log(JSON.stringify(require(process.argv[1])))",config],{encoding:"utf8",env:{...env,SEW_NATIVE_PROTOTYPE:prototype,SEW_NATIVE_RELEASE:release}});
test("both native modes fail closed for production",()=>{
 for(const mode of ["0","1"]){
  const result=readConfig(mode,"1");assert.notEqual(result.status,0);assert.match(result.stderr,/Production native releases require a reviewed bundled shell/);
 }
});
test("legacy debug and bundled prototype remain distinct",()=>{
 const remote=JSON.parse(readConfig("0","").stdout);
 const prototype=JSON.parse(readConfig("1","").stdout);
 assert.equal(remote.webDir,"www");assert.equal(remote.server.url,"https://www.sewsiness.com/app");
 assert.equal(prototype.webDir,"prototype");assert.equal(prototype.server.url,undefined);
 assert.equal(prototype.appId,remote.appId);assert.deepEqual(prototype.server.allowNavigation,[]);assert.equal(prototype.android.allowMixedContent,false);
});
test("candidate uses pinned matching versions and no release workflow",()=>{
 const p=require("./package.json"), lock=require("./package-lock.json");
 for(const name of ["@capacitor/core","@capacitor/cli","@capacitor/android"]){
  assert.equal(p.dependencies[name],"8.7.2");
  assert.equal(lock.packages["node_modules/"+name].version,p.dependencies[name]);
 }
 const yaml=fs.readFileSync(path.resolve(__dirname,"../../.github/workflows/mobile-api36-prototype-validation.yml"),"utf8");
 assert.match(yaml,/assembleDebug/);
 assert.doesNotMatch(yaml,/assembleRelease|bundleRelease|upload-artifact|softprops|secrets\./i);
 assert.match(yaml,/targetSdkVersion:'36'/);
});
