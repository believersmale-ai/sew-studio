const assert=require("node:assert/strict"),test=require("node:test"),{createHmac,randomUUID}=require("node:crypto");
const ts=require("typescript"),fs=require("node:fs");
require.extensions[".ts"]=(module,f)=>module._compile(ts.transpileModule(fs.readFileSync(f,"utf8"),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,esModuleInterop:true}}).outputText,f);
const {isolated,readiness,getConfig,fixtureMetadata}=require("../src/lib/payment-readiness/policy.ts");
const {startHosted,verifyHosted,parseWebhook}=require("../src/lib/payment-readiness/providers.ts");
const env={
 DATABASE_URL:"postgresql://fixture:fixture@localhost:15432/payment_sandbox",SEW_PAYMENT_SANDBOX_ENABLED:"1",SEW_PAYMENT_SANDBOX_ISOLATED:"1",SEW_PAYMENT_SANDBOX_ORIGIN:"https://sandbox.example.invalid",
 SEW_PAYMENT_PAYSTACK_TEST_KEY:"sk_test_fixture_only",SEW_PAYMENT_PAYSTACK_TEST_MERCHANT:"psb_fixture",SEW_PAYMENT_PAYSTACK_TEST_MERCHANT_VERIFIED:"1",
 SEW_PAYMENT_PAYSTACK_TEST_SUBACCOUNT:"ACCT_fixture",SEW_PAYMENT_PAYSTACK_TEST_SPLIT_VERIFIED:"1",SEW_PAYMENT_PAYSTACK_TEST_MOMO_VERIFIED:"1",SEW_PAYMENT_PAYSTACK_TEST_MOMO_SPLIT_VERIFIED:"1",
 SEW_PAYMENT_STRIPE_TEST_KEY:"sk_test_fixture_only",SEW_PAYMENT_STRIPE_TEST_ACCOUNT:"acct_company",SEW_PAYMENT_STRIPE_TEST_WEBHOOK_SECRET:"whsec_fixture_only",SEW_PAYMENT_STRIPE_TEST_MERCHANT_VERIFIED:"1",SEW_PAYMENT_STRIPE_TEST_DESTINATION:"acct_recipient",SEW_PAYMENT_STRIPE_TEST_CONNECT_VERIFIED:"1"
};
const config=(p="paystack",s="freelancer",channel="card",e=env)=>getConfig(p,s,channel,e);
const intent=(cfg,scenario="freelancer")=>({reference:"psb-"+randomUUID(),fixtureTenant:randomUUID(),fixtureItem:randomUUID(),scenario,amount:scenario==="freelancer"?10000:4900,commission:scenario==="freelancer"?600:0,currency:"GHS",provider:cfg.provider,merchant:cfg.merchant,destination:cfg.destination,channel:cfg.channel});
const paystack=(data)=>new Response(JSON.stringify({status:true,data}),{headers:{"content-type":"application/json"}});
const stripe=(data)=>new Response(JSON.stringify(data),{headers:{"content-type":"application/json"}});
test("default-deny live, wrong database, production origins, keys/channel, no secrets in business readiness",()=>{
 assert.equal(isolated({}),false);
 assert.equal(config("paystack","subscription","card",{...env,SEW_PAYMENT_SANDBOX_ENABLED:"0"}),null);
 assert.equal(config("paystack","subscription","card",{...env,DATABASE_URL:"postgresql://fixture@localhost/prod"}),null);
 assert.equal(config("paystack","subscription","card",{...env,RAILWAY_ENVIRONMENT_NAME:"production"}),null);
 assert.equal(config("paystack","subscription","card",{...env,SEW_PAYMENT_SANDBOX_ORIGIN:"https://www.sewsiness.com"}),null);
 assert.equal(config("paystack","subscription","card",{...env,SEW_PAYMENT_PAYSTACK_TEST_KEY:"sk_live_fixture_only"}),null);
 assert.equal(config("paystack","freelancer","mobile_money",{...env,SEW_PAYMENT_PAYSTACK_TEST_MOMO_SPLIT_VERIFIED:"0"}),null);
 assert.equal(config("stripe","freelancer","mobile_money"),null);
 assert.equal(config("stripe","freelancer","card",{...env,SEW_PAYMENT_STRIPE_TEST_CONNECT_VERIFIED:"0"}),null);
 assert.equal(config("stripe","subscription","card",{...env,SEW_PAYMENT_STRIPE_TEST_WEBHOOK_SECRET:"invalid"}),null);
 assert.ok(config());assert.ok(config("stripe"));assert.ok(config("paystack","freelancer","mobile_money"));
 const business=JSON.stringify(readiness(env));assert.ok(!business.includes("sk_test")&&!business.includes("acct_company")&&!business.includes("ACCT_fixture")&&!business.includes("whsec"));
});
test("Paystack init uses fixed amount, one verified subaccount, correct fee bearer, test-only hosted link",async()=>{
 const c=config(),i=intent(c);let calls=0;
 const got=await startHosted(c,i,async(url,opts)=>{
  calls++;assert.equal(opts.redirect,"error");assert.equal(opts.headers.Authorization,"Bearer "+env.SEW_PAYMENT_PAYSTACK_TEST_KEY);
  if(url.endsWith("/subaccount/ACCT_fixture"))return paystack({subaccount_code:"ACCT_fixture",active:true,domain:"test",currency:"GHS"});
  assert.ok(url.endsWith("/transaction/initialize"));let b=JSON.parse(opts.body);assert.equal(b.amount,"10000");assert.equal(b.currency,"GHS");assert.equal(b.reference,i.reference);assert.equal(b.subaccount,"ACCT_fixture");assert.equal(b.transaction_charge,600);assert.equal(b.bearer,"account");assert.deepEqual(b.channels,["card"]);assert.deepEqual(JSON.parse(b.metadata),fixtureMetadata(i));assert.equal(b.email,"sandbox-payer@example.invalid");assert.ok(!b.plan);return paystack({reference:i.reference,authorization_url:"https://checkout.paystack.com/test"});
 });
 assert.equal(calls,2);assert.equal(got.sessionId,i.reference);
 await assert.rejects(startHosted(c,i,async url=>url.includes("/subaccount/")?paystack({subaccount_code:"wrong",active:true,domain:"test",currency:"GHS"}):paystack({})));
 const subscriptionCfg=config("paystack","subscription"),sub=intent(subscriptionCfg,"subscription");
 await assert.rejects(startHosted(subscriptionCfg,sub,async()=>paystack({reference:sub.reference,authorization_url:"https://attacker.example.invalid/"})));
 let hit=false;await assert.rejects(startHosted({...c,secret:"sk_live_fixture_only"},i,async()=>{hit=true;return paystack({})}));assert.equal(hit,false);
});
test("Paystack independently verifies actual amount, currency, channel, immutable fixture refs, domain and split",async()=>{
 const c=config(),i=intent(c);const result={id:42,reference:i.reference,domain:"test",status:"success",amount:i.amount,currency:"GHS",channel:"card",metadata:fixtureMetadata(i),fees:195,subaccount:{subaccount_code:c.destination},fees_split:{paystack:195,integration:405,subaccount:9400}};
 const run=(d)=>verifyHosted(c,i,i.reference,async(url)=>{assert.ok(url.endsWith(i.reference));return paystack(d)});
 assert.deepEqual(await run(result),{transaction:"42",fee:195});
 for(const mutated of [{amount:9999},{currency:"USD"},{domain:"live"},{channel:"mobile_money"},{reference:"other"},{metadata:{...result.metadata,fixture_tenant:randomUUID()}},{metadata:{...result.metadata,fixture_item:randomUUID()}},{metadata:{...result.metadata,merchant:"other"}},{subaccount:{subaccount_code:"ACCT_wrong"}},{fees_split:{...result.fees_split,subaccount:9399}},{fees_split:undefined}])await assert.rejects(run({...result,...mutated}));
 assert.equal(await run({...result,status:"pending"}),null);
});
test("Stripe Checkout only, merchant/connected payout identity verified, idempotent amount and split",async()=>{
 const c=config("stripe"),i=intent(c);const company={id:"acct_company",country:"GB",charges_enabled:true},recipient={id:"acct_recipient",country:"GB",payouts_enabled:true,capabilities:{transfers:"active"}};
 let requests=[];
 const start=async(url,opts)=>{requests.push(url);if(url.endsWith("/account"))return stripe(company);if(url.endsWith("/accounts/acct_recipient"))return stripe(recipient);assert.ok(url.endsWith("/checkout/sessions"));assert.equal(opts.headers["Idempotency-Key"],i.reference);const b=new URLSearchParams(opts.body);assert.equal(b.get("mode"),"payment");assert.equal(b.get("payment_method_types[0]"),"card");assert.equal(b.get("line_items[0][price_data][unit_amount]"),"10000");assert.equal(b.get("payment_intent_data[application_fee_amount]"),"600");assert.equal(b.get("payment_intent_data[transfer_data][destination]"),c.destination);assert.equal(b.get("client_reference_id"),i.reference);assert.equal(b.get("metadata[fixture_tenant]"),i.fixtureTenant);return stripe({id:"cs_test_fixture",livemode:false,url:"https://checkout.stripe.com/pay/test"});};
 assert.equal((await startHosted(c,i,start)).sessionId,"cs_test_fixture");assert.equal(requests.length,3);
 await assert.rejects(startHosted(c,i,async(url)=>url.endsWith("/account")?stripe({...company,id:"acct_wrong"}):stripe(recipient)));
 await assert.rejects(startHosted(c,i,async(url)=>url.endsWith("/account")?stripe(company):stripe({...recipient,country:"GH"})));
 await assert.rejects(startHosted(c,i,async(url)=>url.endsWith("/account")?stripe(company):url.includes("/accounts/")?stripe(recipient):stripe({id:"cs_live_fixture",livemode:true,url:"https://checkout.stripe.com/pay/test"})));
 const meta=fixtureMetadata(i),pi={id:"pi_fixture",livemode:false,status:"succeeded",amount:10000,amount_received:10000,currency:"ghs",metadata:meta,transfer_data:{destination:c.destination},application_fee_amount:600},good={id:"cs_test_fixture",livemode:false,client_reference_id:i.reference,mode:"payment",amount_total:10000,currency:"ghs",metadata:meta,payment_status:"paid",payment_intent:pi};
 const verify=async(d)=>verifyHosted(c,i,good.id,async(url)=>url.endsWith("/account")?stripe(company):url.includes("/accounts/")?stripe(recipient):stripe(d));
 assert.deepEqual(await verify(good),{transaction:"pi_fixture",fee:null});
 assert.equal(await verify({...good,payment_status:"unpaid"}),null);
 for(const bad of [{livemode:true},{amount_total:10001},{currency:"usd"},{client_reference_id:"wrong"},{metadata:{...meta,fixture_item:randomUUID()}},{payment_intent:{...pi,amount_received:0}},{payment_intent:{...pi,transfer_data:{destination:"acct_wrong"}}},{payment_intent:{...pi,application_fee_amount:700}}])await assert.rejects(verify({...good,...bad}));
});
test("signed raw-body and replay timestamp validation, reject live/foreign/altered events",()=>{
 const p=config("paystack","subscription"),i=intent(p,"subscription"),body=JSON.stringify({event:"charge.success",data:{domain:"test",reference:i.reference}}),sign=b=>createHmac("sha512",p.webhookSecret).update(b).digest("hex");
 assert.deepEqual(parseWebhook(p,body,sign(body)),{reference:i.reference,sessionId:i.reference});assert.throws(()=>parseWebhook(p,body+" ",sign(body)));assert.throws(()=>parseWebhook(p,body,null));
 const live=body.replace('"test"','"live"');assert.throws(()=>parseWebhook(p,live,sign(live)));
 const s=config("stripe","subscription"),j=intent(s,"subscription"),raw=JSON.stringify({livemode:false,type:"checkout.session.completed",data:{object:{id:"cs_test_fixture",livemode:false,client_reference_id:j.reference}}}),t=Math.floor(Date.now()/1000);
 const sig=(b,stamp=t)=>"t="+stamp+",v1="+createHmac("sha256",s.webhookSecret).update(stamp+"."+b).digest("hex");
 assert.deepEqual(parseWebhook(s,raw,sig(raw)),{reference:j.reference,sessionId:"cs_test_fixture"});
 assert.throws(()=>parseWebhook(s,raw+" ",sig(raw)));assert.throws(()=>parseWebhook(s,raw,sig(raw,t-301)));const foreign=JSON.stringify({...JSON.parse(raw),account:"acct_other"});assert.throws(()=>parseWebhook(s,foreign,sig(foreign)));
});
