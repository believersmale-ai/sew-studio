const {test}=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs"),vm=require("node:vm"),ts=require("typescript");
function load(path,deps={},env={}){const m={exports:{}};vm.runInNewContext(ts.transpileModule(fs.readFileSync(path,"utf8"),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText,{module:m,exports:m.exports,require:k=>{assert.ok(Object.hasOwn(deps,k),k);return deps[k]},Response,Request,TextDecoder,Uint8Array,process:{env},console});return m.exports;}
const revision="11111111-1111-4111-8111-111111111111",ctx={userId:"fixture-owner",shopId:"fixture-studio",role:"madam"};
const req=(revisionValue,automatic=false)=>new Request("https://sewsiness.com",{headers:{...(revisionValue?{"x-sewsiness-standing-revision":revisionValue}:{}),...(automatic?{"x-sewsiness-automatic-turn":"yes"}:{})}});
test("manual and standing consent fail closed for unknown adult status, stale revision, wrong purpose/provider, missing automatic permission",async()=>{
 let adult=false,current=revision,choices=new Set();
 const guard=load("src/lib/ai-dispatch-consent.server.ts",{"@/lib/account-consent.server":{accountConsentState:async()=>({adultEligible:adult}),hasCurrentStandingConsent:async(c,p,provider,r)=>adult&&r===current&&choices.has(p)&&provider===(p==="automaticTurns"?"local":"cloudflare")}});
 assert.equal(await guard.aiAdultEligible(ctx),false);
 assert.equal(await guard.validateAIDispatchConsent(ctx,req(), "cloudAudio","cloudflare"),false);
 adult=true;assert.equal(await guard.validateAIDispatchConsent(ctx,req(),"cloudAudio","cloudflare"),true);
 choices.add("cloudAudio");assert.equal(await guard.validateAIDispatchConsent(ctx,req(revision),"cloudAudio","cloudflare"),true);
 assert.equal(await guard.validateAIDispatchConsent(ctx,req(revision),"aiText","cloudflare"),false);
 assert.equal(await guard.validateAIDispatchConsent(ctx,req(revision),"cloudAudio","openai"),false);
 assert.equal(await guard.validateAIDispatchConsent(ctx,req(revision,true),"cloudAudio","cloudflare",true),false);
 choices.add("automaticTurns");assert.equal(await guard.validateAIDispatchConsent(ctx,req(revision,true),"cloudAudio","cloudflare",true),true);
 current="22222222-2222-4222-8222-222222222222";assert.equal(await guard.validateAIDispatchConsent(ctx,req(revision,true),"cloudAudio","cloudflare",true),false);
 adult=false;assert.equal(await guard.validateAIDispatchConsent(ctx,req(current,true),"cloudAudio","cloudflare",true),false);
});
test("actual external routes reject ineligible users before reservation/provider; standing guards are additional to explicit request consent",async()=>{
 let adult=false,standing=false,calls=0,reserves=0;
 const guard=load("src/lib/ai-dispatch-consent.server.ts",{"@/lib/account-consent.server":{accountConsentState:async()=>({adultEligible:adult}),hasCurrentStandingConsent:async(c,p,v,r)=>adult&&standing&&r===revision}});
 class Err extends Error{constructor(status,message){super(message);this.status=status;}}
 const common={"@/lib/db/session":{getTenant:async()=>ctx},"@/lib/invitation-origin":{isInvitationOriginAllowed:()=>true},"@/lib/ai-dispatch-consent.server":guard};
 const speech=load("src/app/api/studio-assistant/speech/route.ts",{...common,"@/lib/style-assist-provider":{styleConfiguration:async()=>({}),StyleProviderError:Err},"@/lib/cloud-speech-policy":{MAX_WAV_BYTES:1000,validateCanonicalWav:()=>true},"@/lib/cloud-speech.server":{cloudSpeechReady:()=>true,speechAvailability:async()=>({enabled:true,available:true}),reserveCloudSpeech:async()=>{reserves++;return{}},releaseCloudSpeech:async()=>{},transcribeCloudSpeech:async()=>{calls++;return "fixture"}}},{STYLE_CLOUD_SPEECH_ENABLED:"true",STUDIO_HANDSFREE_ENABLED:"true"});
 const audio=(headers={})=>new Request("https://sewsiness.com",{method:"POST",headers:{"content-type":"audio/wav","x-sewsiness-audio-consent":"yes","x-sewsiness-hands-free":"yes",...headers},body:new Uint8Array(44)});
 const pro=load("src/app/api/studio-assistant/professional/route.ts",{...common,"@/lib/professional-assistant-policy":{validateProfessionalQuestion:s=>s},"@/lib/style-assist-provider":{StyleProviderError:Err},"@/lib/professional-assistant.server":{professionalConfig:async()=>({}),professionalAvailability:async()=>({enabled:true,available:true}),reserveProfessional:async()=>{reserves++;return{}},finishProfessional:async()=>{},askProfessional:async()=>{calls++;return {intent:"clarify",reply:"fixture"}}}});
 const text=(headers={},consent=true)=>new Request("https://sewsiness.com",{method:"POST",headers:{"content-type":"application/json","x-sewsiness-automatic-turn":"yes",...headers},body:JSON.stringify({text:"what fabric",consent})});
 assert.equal((await speech.POST(audio())).status,403);assert.equal((await pro.POST(text())).status,403);assert.equal(reserves,0);assert.equal(calls,0);
 adult=true;
 assert.equal((await speech.POST(audio({"x-sewsiness-standing-revision":revision}))).status,403);
 assert.equal((await pro.POST(text({"x-sewsiness-standing-revision":revision}))).status,403);
 standing=true;assert.equal((await speech.POST(audio({"x-sewsiness-audio-consent":"no","x-sewsiness-standing-revision":revision}))).status,403);assert.equal((await pro.POST(text({"x-sewsiness-standing-revision":revision},false))).status,400);assert.equal(reserves,0);assert.equal(calls,0);
 assert.equal((await speech.POST(audio({"x-sewsiness-standing-revision":revision}))).status,200);assert.equal((await pro.POST(text({"x-sewsiness-standing-revision":revision}))).status,200);assert.equal(reserves,2);assert.equal(calls,2);
});
