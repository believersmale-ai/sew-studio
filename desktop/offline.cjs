"use strict";
const {randomUUID}=require("node:crypto");
// Synthetic, deliberately narrow draft schema. No customer IDs, names, phones,
// email, orders, payment information, AI prompts or privileged actions.
const kinds={measurement:new Set(["bust","waist","hip","sleeve"]),costing:new Set(["material","labour","running","other"]),checklist:new Set(["measurements","fabric","fitting","quality"])};
const seedServer=new Map();
function validate(kind,values){
 if(!Object.hasOwn(kinds,kind)||!values||typeof values!=="object"||Array.isArray(values))throw Error("Unsupported draft");
 const clean={};
 for(const [key,value] of Object.entries(values)){
  if(!kinds[kind].has(key))throw Error("Unsupported field");
  if(kind==="checklist"){if(typeof value!=="boolean")throw Error("Invalid check");}
  else if(typeof value!=="number"||!Number.isFinite(value)||value<0||value>(kind==="measurement"?400:100000))throw Error("Invalid number");
  clean[key]=value;
 }
 if(!Object.keys(clean).length)throw Error("Add at least one value");
 return clean;
}
function createOffline({isAuthorized,isOnline}){
 const drafts=new Map(),server=new Map(seedServer),seen=new Map();
 const check=()=>{if(!isAuthorized())throw Error("Sign in to review drafts");};
 const copy=d=>structuredClone(d);
 function list(){check();return [...drafts.values()].map(copy);}
 function add({kind,values}={}){
   check();const clean=validate(kind,values);
   const id=randomUUID();const draft={id,kind,values:clean,baseRevision:0,state:"pending",idempotencyKey:randomUUID()};
   drafts.set(id,draft);return copy(draft);
 }
 function stageConflict(id){
   check();const d=drafts.get(id);if(!d||d.state!=="pending")throw Error("Pending draft required");
   const values=copy(d.values); const first=Object.keys(values)[0]; values[first]=typeof values[first]==="boolean"?!values[first]:Math.max(0,values[first]-1);
   server.set(id,{revision:d.baseRevision+1,values});return copy(d);
 }
 function sync({id}={}){
   check();if(!isOnline())throw Error("Reconnect before syncing");
   const d=drafts.get(id);if(!d)throw Error("Draft not found");
   if(d.state==="synced")return copy(d);
   const prior=seen.get(d.idempotencyKey);
   if(prior){d.state="synced";d.baseRevision=prior.revision;return copy(d);}
   const current=server.get(id)||{revision:0,values:{}};
   if(current.revision!==d.baseRevision){
     d.state="conflict";d.serverRevision=current.revision;d.serverValues=copy(current.values);return copy(d);
   }
   const result={revision:current.revision+1,values:copy(d.values)};
   server.set(id,result);seen.set(d.idempotencyKey,result);
   d.state="synced";d.baseRevision=result.revision;return copy(d);
 }
 function resolve({id,choice}={}){
  check();const d=drafts.get(id);if(!d||d.state!=="conflict")throw Error("Review a conflict first");
  if(choice==="use-server"){d.values=copy(d.serverValues);d.baseRevision=d.serverRevision;d.state="synced";delete d.serverValues;delete d.serverRevision;return copy(d);}
  if(choice==="keep-copy"){
   const copyDraft=add({kind:d.kind,values:d.values}); // separate record, no overwrite
   d.values=copy(d.serverValues);d.baseRevision=d.serverRevision;d.state="synced";delete d.serverValues;delete d.serverRevision;return copyDraft;
  }
  throw Error("Choose an explicit resolution");
 }
 return Object.freeze({list,add,sync,resolve,stageConflict,clear:()=>{drafts.clear();server.clear();seen.clear();}});
}
module.exports={validate,createOffline};
