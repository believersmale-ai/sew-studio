import test from "node:test";
import assert from "node:assert/strict";
import {createIdleController} from "../../mobile/prototype/session-idle.js";
test("19m warning, 20m lock, only deliberate trusted activity resets",()=>{
 let now=0,warning=0,locked=0,continued=0;
 const idle=createIdleController({now:()=>now,schedule:()=>0,cancel:()=>{},onWarn:()=>warning++,onLock:()=>locked++,onContinue:()=>continued++});
 idle.start();now=18*60_000;assert.equal(idle.activity({type:"keydown",isTrusted:false}),false);
 assert.equal(idle.activity({type:"focus",isTrusted:true}),false);
 now=19*60_000;idle.check();assert.equal(warning,1);
 assert.equal(idle.activity({type:"pointerdown",isTrusted:true}),false);
 now=19*60_000+10;assert.equal(idle.stay({isTrusted:true}),true);assert.equal(continued,1);
 now=idle.status().deadline;idle.check();assert.equal(locked,1);assert.equal(idle.status().active,false);
});
test("resume after sleep locks immediately and never revives expired session",()=>{
 let now=0,locked=0;const idle=createIdleController({now:()=>now,schedule:()=>0,cancel:()=>{},onLock:()=>locked++});
 idle.start();now=21*60_000;assert.equal(idle.activity({type:"pointerdown",isTrusted:true}),false);assert.equal(locked,1);idle.check();assert.equal(locked,1);
});
import {createActivityReporter} from "../../mobile/prototype/session-idle.js";
test("activity reporting cannot loop and cannot carry a prior session into a new login",async()=>{
 let now=1000,calls=0,stillCurrent;const reporter=createActivityReporter({now:()=>now,send:async valid=>{calls++;stillCurrent=valid;}});
 reporter.begin();assert.equal(reporter.deliberate(),false);now+=15000;assert.equal(reporter.deliberate(),true);
 await new Promise(r=>setImmediate(r));assert.equal(calls,1);assert.equal(stillCurrent(),true);
 reporter.stop();assert.equal(stillCurrent(),false);reporter.begin();assert.equal(reporter.deliberate(),false);
 now+=60000;await new Promise(r=>setImmediate(r));assert.equal(calls,1,"No passive heartbeat");
});
