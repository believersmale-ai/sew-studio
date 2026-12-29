import test from "node:test";
import assert from "node:assert/strict";
import {workspaceModel,nativeErrorMessage} from "../prototype/workspace-model.js";
const options=["dashboard","customers","orders","finance","academy"].map(key=>({key,label:key}));
const fixture={userId:"fixture-owner",shopId:"fixture-studio",studioName:"Sample Atelier",role:"madam",navigation:options};
test("owner sees supported tabs and honest unavailable modules",()=>{
 const model=workspaceModel(fixture);
 assert.equal(model.name,"Sample Atelier");
 assert.deepEqual(model.tabs.map(x=>x.key),["dashboard","customers","orders","more"]);
 assert.deepEqual(model.unsupported.map(x=>x.key),["finance","academy"]);
});
test("non-owner cannot enter customer directory even with broad menu response",()=>{
 const model=workspaceModel({...fixture,role:"staff"});
 assert.deepEqual(model.tabs.map(x=>x.key),["dashboard","orders","more"]);
 assert.ok(model.unsupported.some(x=>x.key==="customers"));
});
test("disabled menu stays absent and malformed identity fails closed",()=>{
 assert.deepEqual(workspaceModel({...fixture,navigation:[]}).tabs.map(x=>x.key),["dashboard","more"]);
 assert.throws(()=>workspaceModel({...fixture,shopId:null}));
 assert.throws(()=>workspaceModel({...fixture,role:"super_admin"}));
 assert.throws(()=>workspaceModel({...fixture,navigation:null}));
});
test("authentication failure messages never redirect to website",()=>{
 assert.match(nativeErrorMessage({status:401}),/Sign in again/);
 assert.match(nativeErrorMessage({status:403}),/not permitted/);
 assert.doesNotMatch(nativeErrorMessage({status:503}),/website|browser/i);
});
