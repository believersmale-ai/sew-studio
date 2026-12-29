"use strict";
const {spawnSync}=require("node:child_process");
const path=require("node:path");
const [platform,arch]=process.argv.slice(2);
if(!["win32:x64","darwin:x64","darwin:arm64"].includes(platform+":"+arch))throw Error("Choose Windows x64, macOS Intel or macOS Apple Silicon");
if(process.env.SEW_NATIVE_RELEASE==="1"||process.env.SEW_DESKTOP_RELEASE==="1")throw Error("Production signing and distribution remain blocked");
const result=spawnSync(process.execPath,[path.join(__dirname,"prepare.cjs")],{stdio:"inherit"});
if(result.status!==0)process.exit(result.status||1);
(async()=>{
 const {packager}=await import("@electron/packager");
 const locations=await packager({dir:__dirname,name:"Sewsiness Review",appBundleId:"com.sewsiness.review",platform,arch,out:path.join(__dirname,"dist"),overwrite:true,asar:true,prune:true,ignore:[/^\/dist($|\/)/,/^\/tests($|\/)/,/^\/review($|\/)/,/^\/release-review($|\/)/,/^\/renderer($|\/)/,/^\/package-review\.cjs$/,/^\/prepare\.cjs$/,/^\/connected(?:-main|-preload|-runtime)?\.cjs$/]});
 console.log("UNSIGNED SYNTHETIC REVIEW PACKAGE ONLY:",locations);
})().catch(error=>{console.error(error);process.exitCode=1;});
