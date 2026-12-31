const assert=require("node:assert/strict"),test=require("node:test"),{createHmac,randomUUID}=require("node:crypto"),ts=require("typescript"),fs=require("node:fs");
require.extensions[".ts"]=(module,f)=>module._compile(ts.transpileModule(fs.readFileSync(f,"utf8"),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,esModuleInterop:true}}).outputText,f);
const {authorised,approvalHash,keyHash,commissionMinor,coverage,draftValid,sha}=require("../src/lib/commercial-payments/policy.ts"),{startCommercial,verifyCommercial,signedCommercialEvent}=require("../src/lib/commercial-payments/providers.ts");
const s={key:"sk_live_FAKE_ONLY_NOT_A_CREDENTIAL",webhook:"sk_live_FAKE_ONLY_NOT_A_CREDENTIAL"};
function release(provider="paystack",scope="freelancer",secret=s){
 const core={id:randomUUID(),provider,scope,merchant_id:provider==="paystack"?"ps_123456":"acct_company123",mobile_money:provider==="paystack",commission_bps:scope==="freelancer"?600:0,commercial_evidence:"synthetic commercial approval",legal_evidence:"synthetic legal approval",merchant_evidence:"synthetic merchant record",sandbox_evidence:"synthetic test evidence",webhook_evidence:"synthetic webhook evidence",refund_evidence:"synthetic refund evidence",prices_hash:sha("prices"),key_hash:keyHash(secret)};
 return {...core,approval_hash:approvalHash(core),enabled_at:new Date(),disabled_at:null};
}
function intent(r){return {id:randomUUID(),reference:"sc-"+randomUUID(),provider:r.provider,kind:r.scope,amount_minor:10000,commission_minor:r.scope==="freelancer"?600:0,channel:"card",currency:"GHS",destination:r.scope==="freelancer"?(r.provider==="paystack"?"ACCT_fixture":"acct_recipient123"):null,release_id:r.id};}
const pay=data=>new Response(JSON.stringify({status:true,data})),stripe=data=>new Response(JSON.stringify(data));
test("live key, draft, or arbitrary switch cannot enable; exact independent authorisation, immutable evidence and approved price are required",()=>{
 const r=release(),env={SEW_COMMERCIAL_ONLINE_ALLOWED:"1",SEW_COMMERCIAL_APPROVED_RELEASES:r.id+":"+r.approval_hash};
 assert.ok(draftValid(r));assert.equal(authorised(r,s,r.prices_hash,{}),false);assert.equal(authorised(r,s,r.prices_hash,{SEW_COMMERCIAL_ONLINE_ALLOWED:"1"}),false);
 assert.equal(authorised({...r,enabled_at:null},s,r.prices_hash,env),false);assert.equal(authorised({...r,enabled_at:null},s,r.prices_hash,env,true),true);
 assert.equal(authorised(r,{...s,key:"sk_live_WRONG_DIFFERENT_KEY"},r.prices_hash,env),false);assert.equal(authorised(r,s,sha("changed price"),env),false);assert.equal(authorised({...r,legal_evidence:"changed"},s,r.prices_hash,env),false);assert.equal(authorised({...r,commission_bps:800},s,r.prices_hash,env),false);assert.equal(authorised({...r,disabled_at:new Date()},s,r.prices_hash,env),false);
 assert.equal(authorised(r,s,r.prices_hash,env),true);assert.equal(commissionMinor(10000,600),600);assert.equal(commissionMinor(1001,500),50);assert.throws(()=>commissionMinor(10000,900));
 assert.deepEqual(coverage(new Date("2027-01-31T11:00:00Z"),"monthly"),{start:"2027-01-31",end:"2027-02-28"});assert.deepEqual(coverage(new Date("2028-02-29T11:00:00Z"),"annual"),{start:"2028-02-29",end:"2029-02-28"});
});
test("mocked Paystack live adapter requires staged company and recipient, exact amount split, validates signed/independent receipt",async()=>{
 const r=release(),i=intent(r);let metadata;
 const mock=async(url,opts)=>{
  if(url.includes("/subaccount/"))return pay({subaccount_code:i.destination,active:true,is_verified:true,domain:"live",currency:"GHS",integration:123456});
  assert.ok(url.endsWith("/transaction/initialize"));assert.equal(opts.redirect,"error");const b=JSON.parse(opts.body);assert.equal(b.amount,"10000");assert.equal(b.transaction_charge,600);assert.equal(b.bearer,"account");assert.deepEqual(b.channels,["card"]);assert.equal(b.reference,i.reference);assert.equal(b.currency,"GHS");assert.ok(!b.plan);metadata=JSON.parse(b.metadata);assert.equal(metadata.invoice,i.id);assert.equal(metadata.release,r.id);
  return pay({reference:i.reference,authorization_url:"https://checkout.paystack.com/fixture"});
 };
 assert.equal((await startCommercial(r,s,i,"fixture@example.invalid",mock)).session,i.reference);
 await assert.rejects(startCommercial({...r,enabled_at:null},s,i,"fixture@example.invalid",async()=>{throw Error("network must not run")}));
 await assert.rejects(startCommercial(r,s,i,"fixture@example.invalid",async()=>pay({subaccount_code:i.destination,active:true,is_verified:true,domain:"live",currency:"GHS",integration:999999})));
 const d={domain:"live",reference:i.reference,amount:10000,currency:"GHS",channel:"card",metadata,status:"success",id:"12345678",fees:195,subaccount:{subaccount_code:i.destination},fees_split:{paystack:195,integration:405,subaccount:9400}};
 assert.deepEqual(await verifyCommercial(r,s,i,i.reference,async()=>pay(d)),{transaction:"12345678",fee:195});
 for(const change of [{domain:"test"},{amount:9999},{currency:"USD"},{reference:"bad"},{metadata:{...metadata,invoice:randomUUID()}},{subaccount:{subaccount_code:"bad"}},{fees_split:{paystack:195,integration:500,subaccount:9305}}])await await assert.rejects(verifyCommercial(r,s,i,i.reference,async()=>pay({...d,...change})));
 const body=JSON.stringify({event:"charge.success",data:{domain:"live",reference:i.reference}}),sign=b=>createHmac("sha512",s.webhook).update(b).digest("hex");
 assert.equal(signedCommercialEvent("paystack",s,body,sign(body)).kind,"paid");assert.throws(()=>signedCommercialEvent("paystack",s,body+" ",sign(body)));
 const refund=JSON.stringify({event:"refund.processed",data:{transaction:{id:12345678}}});assert.deepEqual(signedCommercialEvent("paystack",s,refund,sign(refund)),{kind:"exception",transaction:"12345678",category:"refund"});
});
test("mocked Stripe destination checkout validates company, recipient, mode, signed timestamps and amount; no recurring payment",async()=>{
 const sec={key:"sk_live_FAKE_ONLY_NOT_A_CREDENTIAL",webhook:"whsec_FAKE_ONLY_NOT_A_CREDENTIAL"},r=release("stripe","freelancer",sec),i=intent(r);
 let metadata={};const account={id:r.merchant_id,country:"GB",charges_enabled:true},recipient={id:i.destination,country:"GB",payouts_enabled:true,capabilities:{transfers:"active"}};
 const base=(url)=>url.endsWith("/account")?stripe(account):url.includes("/accounts/")?stripe(recipient):null;
 const mock=async(url,opts)=>{const check=base(url);if(check)return check;
  assert.ok(url.endsWith("/checkout/sessions"));const b=new URLSearchParams(opts.body);assert.equal(b.get("mode"),"payment");assert.equal(b.get("line_items[0][price_data][unit_amount]"),"10000");assert.equal(b.get("payment_intent_data[application_fee_amount]"),"600");assert.equal(b.get("payment_intent_data[transfer_data][destination]"),i.destination);assert.equal(opts.headers["Idempotency-Key"],i.reference);
  metadata=Object.fromEntries([...b].filter(([k])=>k.startsWith("metadata[")).map(([k,v])=>[k.slice(9,-1),v]));return stripe({id:"cs_live_fixture",livemode:true,url:"https://checkout.stripe.com/fixture"});
 };
 assert.equal((await startCommercial(r,sec,i,"fixture@example.invalid",mock)).session,"cs_live_fixture");
 const pi={id:"pi_fixture",livemode:true,status:"succeeded",amount:10000,amount_received:10000,currency:"ghs",metadata,transfer_data:{destination:i.destination},application_fee_amount:600},d={id:"cs_live_fixture",livemode:true,client_reference_id:i.reference,mode:"payment",amount_total:10000,currency:"ghs",metadata,payment_status:"paid",payment_intent:pi};
 assert.deepEqual(await verifyCommercial(r,sec,i,d.id,async url=>base(url)??stripe(d)),{transaction:"pi_fixture",fee:null});
 await assert.rejects(verifyCommercial(r,sec,i,d.id,async url=>base(url)??stripe({...d,livemode:false})));
 await assert.rejects(verifyCommercial(r,sec,i,d.id,async url=>base(url)??stripe({...d,payment_intent:{...pi,transfer_data:{destination:"acct_other"}}})));
 const raw=JSON.stringify({livemode:true,type:"checkout.session.completed",data:{object:{livemode:true,id:d.id,client_reference_id:i.reference}}}),t=Math.floor(Date.now()/1000),sign=(b,stamp=t)=>"t="+stamp+",v1="+createHmac("sha256",sec.webhook).update(stamp+"."+b).digest("hex");
 assert.equal(signedCommercialEvent("stripe",sec,raw,sign(raw)).kind,"paid");assert.throws(()=>signedCommercialEvent("stripe",sec,raw,sign(raw,t-301)));
});
