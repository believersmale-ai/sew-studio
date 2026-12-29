const {test}=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs"),vm=require("node:vm"),ts=require("typescript"),crypto=require("node:crypto");
function load(path,deps={},fetch=()=>{throw Error("Unexpected network")}){
 const m={exports:{}},logs=[];
 vm.runInNewContext(ts.transpileModule(fs.readFileSync(path,"utf8"),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText,{module:m,exports:m.exports,require:k=>{assert.ok(Object.hasOwn(deps,k),k);return deps[k]},Response,AbortSignal,AbortController,URL,fetch,setTimeout,clearTimeout,process:{env:{NODE_ENV:"development"}},console:{error:(...a)=>logs.push(a),warn:(...a)=>logs.push(a)}});
 return {...m.exports,logs};
}
const privateDetail="sensitive-person@example.invalid token=fixture-one-time-token secret=fixture-provider-key";
test("shared database response and log expose only bounded categories, not provider error metadata",async()=>{
 const db=load("src/lib/db/errors.ts");
 const response=db.dbErrorResponse({code:"23505",message:privateDetail,detail:privateDetail,stack:privateDetail},"freelancer/open-jobs GET");
 assert.equal(response.status,500);assert.deepEqual(await response.json(),{error:"Something went wrong. Please try again."});
 assert.match(JSON.stringify(db.logs),/constraint/);assert.doesNotMatch(JSON.stringify(db.logs),/example.invalid|token=|provider-key/);
 const missing=db.dbErrorResponse({code:"42P01",message:privateDetail},"dynamic@example.invalid");
 assert.equal(missing.status,503);assert.deepEqual(await missing.json(),{error:"This service is temporarily unavailable. Please try again later."});
 assert.doesNotMatch(JSON.stringify(db.logs),/example.invalid|token=|provider-key/);
});
test("provider failure body and exception cannot reach mail logs or returned error",async()=>{
 const deps={"nodemailer":{},"@/lib/integration-settings":{getSettings:async()=>({email_provider:"resend",resend_api_key:"fixture-provider-key",email_from:"fixture@example.invalid",resend_api_url:"https://fixture.invalid",apps_script_url:"",apps_script_secret:""})},"@/lib/public-links":{SEWSINESS_PUBLIC_ORIGIN:"https://sewsiness.com",mailLinksArePublic:()=>true}};
 const msg={to:"sensitive-person@example.invalid",subject:"Private",body:"https://sewsiness.com/reset?token=fixture-one-time-token",type:"password_reset"};
 const rejected=load("src/lib/mailer.ts",deps,async()=>new Response(privateDetail,{status:422}));
 const result=await rejected.sendEmailDetailed(msg);assert.equal(result.ok,false);assert.equal(result.error,"Resend answered 422");
 const unavailable=load("src/lib/mailer.ts",deps,async()=>{throw Error(privateDetail);});
 const failure=await unavailable.sendEmailDetailed(msg);assert.equal(failure.ok,false);assert.equal(failure.error,"Email delivery could not be confirmed");
 for(const value of [result,failure,rejected.logs,unavailable.logs])assert.doesNotMatch(JSON.stringify(value),/example.invalid|token=|provider-key/);
});
test("failed freelancer verification does not print even a dev one-time link or address",async()=>{
 const verification=load("src/lib/freelancer-verification.ts",{"crypto":crypto,"@/lib/db/pool":{getPool:()=>({query:async()=>({rows:[]})})},"@/lib/public-links":{SEWSINESS_PUBLIC_ORIGIN:"https://sewsiness.com"},"@/lib/mailer":{sendEmail:async()=>false},"@/lib/security":{generateUrlToken:()=>"fixture-one-time-token"}});
 const result=await verification.sendFreelancerVerification({freelancerId:"fixture",name:"Synthetic",email:"sensitive-person@example.invalid",appUrl:"https://sewsiness.com"});
 assert.equal(result.sent,false);assert.doesNotMatch(JSON.stringify(verification.logs),/example.invalid|fixture-one-time-token/);
});
test("notification exceptions are logged only by operation; no credentials or customer details",async()=>{
 const notify=load("src/lib/notify.ts",{"@/lib/security":{generatePortalToken:()=>"fixture"},"@/lib/integration-settings":{getSettings:async()=>({apps_script_url:"https://fixture.invalid",apps_script_secret:"fixture-provider-key"})}},async()=>{throw Error(privateDetail)});
 assert.equal(await notify.sendViaGoogleAppsScript({shopId:"fixture",channel:"email",recipient:"sensitive-person@example.invalid",title:"Private",body:"fixture-one-time-token",type:"message"}),false);
 await notify.notifyCustomer({from:()=>{throw Error(privateDetail)}},{shopId:"fixture",customerId:"fixture",type:"message",title:"Private",body:"private"});
 assert.doesNotMatch(JSON.stringify(notify.logs),/example.invalid|token=|provider-key|fixture-one-time-token/);
});
