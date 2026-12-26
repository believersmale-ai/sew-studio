const {test}=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs"),vm=require("node:vm"),ts=require("typescript"),{randomUUID}=require("node:crypto");
function load(path,deps={},env={},fetch=()=>{throw Error("Unexpected external request")}){const module={exports:{}};vm.runInNewContext(ts.transpileModule(fs.readFileSync(path,"utf8"),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText,{module,exports:module.exports,require:k=>{assert.ok(Object.hasOwn(deps,k),k);return deps[k]},Response,Request,TextDecoder,AbortSignal,process:{env},fetch,console},{filename:path});return module.exports;}
const policy=load("src/lib/style-conversation-policy.ts",{zod:require("zod")});
const stylePolicy=load("src/lib/style-assist-policy.ts",{zod:require("zod")});
const account="a".repeat(32),customerId=randomUUID(),shopId=randomUUID();
const env={STYLE_CONVERSATION_ENABLED:"true",STYLE_CLOUDFLARE_FREE_APPROVED_ACCOUNT:account};
class StyleProviderError extends Error {constructor(status,message){super(message);this.status=status;}}
const config={textReady:true,provider:"cloudflare",textModel:stylePolicy.providers.cloudflareText,cfg:{style_cloudflare_account:account,style_cloudflare_token:"fixture-not-real",style_cloudflare_free_confirmed:"true"}};
const turns=[{role:"user",text:"Suggest a neckline for an African print dress."},{role:"assistant",text:"A square neckline is a practical starting point."},{role:"user",text:"Could we use a round neckline instead?"}];
const payload={customerId,consent:true,garmentAudience:"menswear",turns};
const provider=(envOverride=env,fetch)=>load("src/lib/style-conversation-provider.ts",{"@/lib/style-assist-provider":{StyleProviderError},"@/lib/style-assist-policy":stylePolicy,"@/lib/style-conversation-policy":policy},envOverride,fetch);
test("consent, garment-only message bounds, consecutive roles and strict keys",()=>{
  assert.equal(policy.conversationSchema.safeParse(payload).success,true);
  assert.equal(policy.conversationSchema.safeParse({...payload,garmentAudience:"womenswear"}).success,true);
  assert.equal(policy.conversationSchema.safeParse({...payload,garmentAudience:"unisex"}).success,true);
  assert.equal(policy.conversationSchema.parse({customerId,consent:true,turns}).garmentAudience,"unspecified");
  for(const bad of [{...payload,garmentAudience:"customer identity male"},{...payload,consent:false},{...payload,customerName:"Fixture Name"},{...payload,turns:[{role:"assistant",text:"Dress"}]},{...payload,turns:[{role:"user",text:"Body measurement: bust 40 inches"}]},{...payload,turns:[{role:"user",text:"Email: x@example.test"}]},{...payload,turns:[{role:"user",text:"Customer name Alice"}]},{...payload,turns:[{role:"user",text:"x".repeat(401)}]},{...payload,turns:[...turns,...turns,...turns]}])assert.equal(policy.conversationSchema.safeParse(bad).success,false);
});
test("default off, unverified account, paid provider refused; real conversation request mocked, no personal identifiers or hidden reasoning",async()=>{
  for(const [e,c] of [[{},config],[env,{...config,provider:"openai"}],[env,{...config,cfg:{...config.cfg,style_cloudflare_free_confirmed:"false"}}],[env,{...config,cfg:{...config.cfg,style_cloudflare_account:"b".repeat(32)}}]]){const p=provider(e);assert.equal(p.conversationReady(c),false);await assert.rejects(p.replyToStylist(c,turns),{status:503});}
  let requests=0;const p=provider(env,async(url,init)=>{requests++;assert.ok(url.endsWith(stylePolicy.providers.cloudflareText));assert.equal(init.redirect,"error");const body=JSON.parse(init.body);assert.equal(body.max_completion_tokens,400);assert.equal(body.store,false);assert.equal(body.stream,false);assert.deepEqual(JSON.parse(body.messages[1].content),{garmentAudience:"menswear",turns});assert.doesNotMatch(JSON.stringify(body),new RegExp(customerId));return Response.json({success:true,result:{choices:[{finish_reason:"stop",message:{reasoning_content:"Private reasoning",content:"Yes, a round neckline can work."}}]}});});
  assert.equal(await p.replyToStylist(config,turns,"menswear"),"Yes, a round neckline can work.");assert.equal(requests,1);
  for(const result of [{choices:[{finish_reason:"length",message:{content:"Partial"}}]},{choices:[{message:{reasoning_content:"Not final"}}]},{response:"x".repeat(901)}]){let count=0;const q=provider(env,async()=>{count++;return Response.json({success:true,result});});await assert.rejects(q.replyToStylist(config,turns),{status:502});assert.equal(count,1);}
});
test("route denies wrong tenant, expired plan, quota, missing consent and huge body before provider call; reserves same shared text quota exactly once",async()=>{
  let ctx=null,plan="trial",reserved=0,calls=0,found=true,quota=false,ready=true;
  const r=load("src/app/api/style-assist/conversation/route.ts",{"@/lib/db/session":{getTenant:async()=>ctx},"@/lib/style-assist-provider":{styleConfiguration:async()=>config},"@/lib/style-assist.server":{stylePlan:async()=>{if(plan!=="trial")throw new StyleProviderError(403,"View only");return plan;},reserveStyleAttempt:async(c,p,cfg,kind)=>{assert.equal(c.shopId,shopId);assert.equal(kind,"text");if(quota)throw new StyleProviderError(429,"Quota exhausted");reserved++;},styleError:e=>Response.json({error:e.message},{status:e.status??503}),styleUsage:async()=>({textRemaining:9})},"@/lib/style-conversation-provider":{conversationReady:()=>ready,replyToStylist:async(c,t,audience)=>{calls++;assert.equal(t.length,3);assert.equal(audience,"menswear");return "A round neckline works.";}},"@/lib/style-conversation-policy":policy},env);
  const request=(p=payload)=>new Request("http://fixture/api",{method:"POST",body:JSON.stringify(p)});
  assert.equal((await r.POST(request())).status,401);ctx={shopId,db:{from:t=>({select:f=>({eq:(col,id)=>{assert.equal(col,"id");assert.equal(id,customerId);return {eq:(col,id)=>{assert.equal(col,"shop_id");assert.equal(id,shopId);return {maybeSingle:async()=>({data:found?{id:customerId}:null})};}};}})})}};
  plan="expired";assert.equal((await r.POST(request())).status,403);plan="trial";
  assert.equal((await r.POST(request({...payload,consent:false}))).status,400);assert.equal((await r.POST(request({...payload,other:"x".repeat(20000)}))).status,400);
  found=false;assert.equal((await r.POST(request())).status,404);found=true;ready=false;assert.equal((await r.POST(request())).status,503);ready=true;quota=true;assert.equal((await r.POST(request())).status,429);assert.equal(calls,0);assert.equal(reserved,0);quota=false;
  assert.equal((await r.POST(request())).status,200);assert.equal(calls,1);assert.equal(reserved,1);assert.equal((await (await r.GET()).json()).textRemaining,9);
});
