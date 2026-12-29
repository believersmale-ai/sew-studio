const {test}=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs"),vm=require("node:vm"),ts=require("typescript"),crypto=require("node:crypto");
function load(path,deps={}){const mod={exports:{}};vm.runInNewContext(ts.transpileModule(fs.readFileSync(path,"utf8"),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText,{module:mod,exports:mod.exports,require:k=>{assert.ok(Object.hasOwn(deps,k),k);return deps[k]},crypto:crypto.webcrypto,TextEncoder,Uint8Array,Intl},{filename:path});return mod.exports;}
const policy=load("src/lib/assistant-preferences-policy.ts",{zod:require("zod")});
const dialogues=load("src/lib/studio-assistant-dialogue.ts",{"./studio-assistant-commands":{}});
const r=load("src/lib/studio-preference-learning.ts",{zod:require("zod"),"./assistant-preferences-policy":policy,"./studio-assistant-dialogue":dialogues});
const plain=x=>JSON.parse(JSON.stringify(x));
const scope=(u,s)=>crypto.createHash("sha256").update(u+":"+s).digest("hex");
const user="one-user",studio="one-studio",revision=crypto.randomUUID();
const state={scope:scope(user,studio),available:true,memory:{revision,preferences:{...policy.defaultPreferences,language:"en-GH",designStyle:"classic",workHabit:"quick-options"}}};
test("only explicit, isolated, fixed enum preferences are recognized",()=>{
 for(const [phrase,field,value] of [["Keep replies brief","tone","concise"],["Use detailed guidance","tone","detailed"],["Please remember that I prefer menswear","garmentAudience","menswear"],["I prefer womenswear designs","garmentAudience","womenswear"],["I prefer classic designs","designStyle","classic"],["Guide me step-by-step","workHabit","step-by-step"],["Give me quick options","workHabit","quick-options"],["Reply in Ghanaian English","language","en-GH"]])assert.deepEqual(plain(r.recognizePreference(phrase)),{field,value});
 for(const invalid of ["I prefer menswear for Alice","Alice likes menswear","keep replies brief and delete orders","keep replies brief; transfer payment","tell me what Sarah prefers","remember my address is Home","I prefer bust 38","I am a menswear designer","remember my password", "I prefer menswear\nuse detailed guidance","customer name is Bob","use detailed guidance for order 123","how many orders are overdue?","I do not prefer detailed guidance"])assert.equal(r.recognizePreference(invalid),null,invalid);
});
test("scope validated against active account/studio, malformed data rejected, opt-out disables use",async()=>{
 assert.deepEqual(plain(await r.validatedPreferenceState(state,user,studio)),plain(state));
 assert.equal(await r.validatedPreferenceState(state,"another-user",studio),null);
 assert.equal(await r.validatedPreferenceState(state,user,"another-studio"),null);
 assert.equal(await r.validatedPreferenceState({...state,memory:{...state.memory,preferences:{...state.memory.preferences,customer:"Alice"}}},user,studio),null);
 assert.equal(await r.validatedPreferenceState({...state,scope:"a".repeat(64)},user,studio),null);
 assert.equal(r.savedPreferenceForReply({...state,available:false}),null);
 assert.equal(r.savedPreferenceForReply({...state,memory:null}),null);
 assert.equal(r.savedPreferenceForReply(null),null);
});
test("explicit edit and consent build only a revision-bound enum payload, retaining other preferences",()=>{
 const proposal={state,change:r.recognizePreference("keep replies brief")};
 assert.equal(r.preferenceSavePayload(proposal,"concise",false),null);
 assert.equal(r.preferenceSavePayload(proposal,"Alice 38",true),null);
 assert.equal(r.preferenceSavePayload({...proposal,state:{...state,available:false}},"concise",true),null);
 const payload=plain(r.preferenceSavePayload(proposal,"detailed",true));
 assert.deepEqual(payload,{scope:state.scope,expectedRevision:revision,consent:true,preferences:{...state.memory.preferences,tone:"detailed"}});
 assert.equal(policy.savePreferencesSchema.safeParse(payload).success,true);
 const empty={state:{...state,memory:null},change:r.recognizePreference("I prefer menswear")};
 assert.deepEqual(plain(r.preferenceSavePayload(empty,"unisex",true)),{scope:state.scope,expectedRevision:null,consent:true,preferences:{...policy.defaultPreferences,garmentAudience:"unisex"}});
 assert.equal(JSON.stringify(payload).includes("keep replies brief"),false);
});
test("local response presentation keeps verified numbers, date, currency and receipt caveats",()=>{
 const fact={topic:"orders",period:"overdue"},data={count:3,asOf:"2026-12-26T10:00:00Z"};
 const baseline=dialogues.factReply(fact,data);
 assert.equal(r.personalizedFactReply(fact,data,null),baseline);
 assert.equal(r.personalizedFactReply(fact,data,{...policy.defaultPreferences,tone:"concise"}),"You have 3 overdue orders (Ghana time).");
 const detailed=r.personalizedFactReply(fact,data,{...policy.defaultPreferences,tone:"detailed"});assert.ok(detailed.includes("3 overdue orders (Ghana time)"));assert.ok(detailed.includes("before making changes"));
 const steps=r.personalizedFactReply(fact,data,{...policy.defaultPreferences,workHabit:"step-by-step"});assert.match(steps,/1\. You have 3 overdue orders \(Ghana time\)\.\s*2\./);
 const receipts={topic:"receipts",period:"month"},money={...data,amount:250,currency:"GHS"};
 for(const p of [null,{...policy.defaultPreferences,tone:"concise"},{...policy.defaultPreferences,tone:"detailed"},{...policy.defaultPreferences,workHabit:"explain-choices"}]){
  const reply=r.personalizedFactReply(receipts,money,p);assert.match(reply,/GHS 250\.00 in recorded payments this month \(3 payment records\)\. This is receipts, not profit or booked sales\./);
 }
});
