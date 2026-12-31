import {createHmac,timingSafeEqual} from "node:crypto";
import {fixtureMetadata,metadataMatches,type Intent,type ProviderConfig} from "./policy";
type Json=Record<string,any>;
type Requester=typeof fetch;
const same=(a:string,b:string)=>{if(!/^[a-f0-9]+$/i.test(a)||a.length!==b.length)return false;const x=Buffer.from(a,"hex"),y=Buffer.from(b,"hex");return x.length===y.length&&timingSafeEqual(x,y)};
export const validReference=(r:unknown):r is string=>typeof r==="string"&&/^psb-[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/.test(r);
const validSession=(s:unknown):s is string=>typeof s==="string"&&/^cs_test_[A-Za-z0-9_-]{5,200}$/.test(s);
function checkoutUrl(value:unknown,hostname:string){
 if(typeof value!=="string"||value.length>3000)throw Error("Invalid hosted checkout");
 const u=new URL(value);if(u.protocol!=="https:"||u.hostname!==hostname||u.username||u.password||u.port)throw Error("Invalid hosted checkout");
 return value;
}
async function request(cfg:ProviderConfig,path:string,data?:object,requester:Requester=fetch,idem?:string):Promise<Json>{
 if(!/^sk_test_[A-Za-z0-9_-]{8,250}$/.test(cfg.secret))throw Error("Only test credentials are accepted");
 const pay=cfg.provider==="paystack",headers:Record<string,string>={Authorization:"Bearer "+cfg.secret};
 let body:string|undefined;
 if(data){headers["Content-Type"]=pay?"application/json":"application/x-www-form-urlencoded";if(pay)body=JSON.stringify(data);else body=new URLSearchParams(data as Record<string,string>).toString();}
 if(!pay&&idem)headers["Idempotency-Key"]=idem;
 const r=await requester((pay?"https://api.paystack.co":"https://api.stripe.com/v1")+path,{method:data?"POST":"GET",headers,body,redirect:"error",cache:"no-store",signal:AbortSignal.timeout(12000)});
 const obj=await r.json().catch(()=>null);
 if(!r.ok||!obj||pay&&obj.status!==true)throw Error("Sandbox provider request failed");
 return pay?obj.data:obj;
}
function assertBinding(c:ProviderConfig,i:Intent){
 if(c.provider!==i.provider||c.merchant!==i.merchant||c.channel!==i.channel||c.destination!==i.destination||c.currency!==i.currency||!validReference(i.reference))throw Error("Payment configuration changed");
}
async function confirmStripeAccount(c:ProviderConfig,r:Requester){
 const company=await request(c,"/account",undefined,r);
 if(company.id!==c.merchant||!company.charges_enabled)throw Error("Merchant identity or eligibility not confirmed");
 if(c.destination){
  const recipient=await request(c,"/accounts/"+encodeURIComponent(c.destination),undefined,r);
  if(recipient.id!==c.destination||recipient.country!==company.country||recipient.payouts_enabled!==true||recipient.capabilities?.transfers!=="active")throw Error("Connected recipient eligibility not confirmed");
 }
}
export async function startHosted(c:ProviderConfig,i:Intent,r:Requester=fetch){
 assertBinding(c,i);
 const metadata=fixtureMetadata(i);
 if(c.provider==="paystack"){
  if(c.destination){
   const sub=await request(c,"/subaccount/"+encodeURIComponent(c.destination),undefined,r);
   if(sub.subaccount_code!==c.destination||sub.active!==true||sub.domain!=="test"||sub.currency!=="GHS")throw Error("Test subaccount not eligible");
  }
  const data=await request(c,"/transaction/initialize",{email:"sandbox-payer@example.invalid",amount:String(i.amount),currency:i.currency,reference:i.reference,channels:[i.channel],callback_url:c.origin+"/admin/payment-readiness",metadata:JSON.stringify(metadata),...(c.destination?{subaccount:c.destination,transaction_charge:i.commission,bearer:"account"}:{})},r);
  if(data.reference!==i.reference)throw Error("Checkout reference mismatch");
  return {sessionId:i.reference,url:checkoutUrl(data.authorization_url,"checkout.paystack.com")};
 }
 await confirmStripeAccount(c,r);
 // Checkout collects cardholder details at Stripe, not on Sewsiness. One-time payment only.
 const fields:Record<string,string>={mode:"payment","payment_method_types[0]":"card","line_items[0][price_data][currency]":"ghs","line_items[0][price_data][product_data][name]":"Sewsiness SYNTHETIC sandbox fixture","line_items[0][price_data][unit_amount]":String(i.amount),"line_items[0][quantity]":"1",client_reference_id:i.reference,success_url:c.origin+"/admin/payment-readiness",cancel_url:c.origin+"/admin/payment-readiness"};
 for(const [k,v] of Object.entries(metadata)){fields["metadata["+k+"]"]=v;fields["payment_intent_data[metadata]["+k+"]"]=v;}
 if(c.destination){fields["payment_intent_data[transfer_data][destination]"]=c.destination;fields["payment_intent_data[application_fee_amount]"]=String(i.commission);}
 const data=await request(c,"/checkout/sessions",fields,r,i.reference);
 if(data.livemode!==false||!validSession(data.id))throw Error("Not a test checkout");
 return {sessionId:data.id,url:checkoutUrl(data.url,"checkout.stripe.com")};
}
export async function verifyHosted(c:ProviderConfig,i:Intent,sessionId:string,r:Requester=fetch){
 assertBinding(c,i);
 if(c.provider==="paystack"){
  if(sessionId!==i.reference)throw Error("Invalid checkout reference");
  const d=await request(c,"/transaction/verify/"+encodeURIComponent(i.reference),undefined,r);
  if(d.reference!==i.reference||d.domain!=="test"||d.amount!==i.amount||d.currency!==i.currency||d.channel!==i.channel||!metadataMatches(typeof d.metadata==="string"?JSON.parse(d.metadata):d.metadata,i))throw Error("Transaction mismatch");
  if(d.status!=="success")return null;
  if(!Number.isSafeInteger(d.id)||d.id<=0||!Number.isSafeInteger(d.fees)||d.fees<0||d.fees>i.amount)throw Error("Invalid verified transaction");
  if(i.destination){
   const f=d.fees_split;
   if(d.subaccount?.subaccount_code!==i.destination||!f||f.paystack!==d.fees||f.subaccount!==i.amount-i.commission||f.integration!==i.commission-d.fees||f.integration<0)throw Error("Unverified split allocation");
  }else if(d.subaccount?.subaccount_code)throw Error("Unexpected split");
  return {transaction:String(d.id),fee:d.fees as number};
 }
 if(!validSession(sessionId))throw Error("Invalid test session");
 await confirmStripeAccount(c,r);
 const d=await request(c,"/checkout/sessions/"+encodeURIComponent(sessionId)+"?expand%5B%5D=payment_intent",undefined,r);
 if(d.id!==sessionId||d.livemode!==false||d.client_reference_id!==i.reference||d.mode!=="payment"||d.amount_total!==i.amount||d.currency!=="ghs"||!metadataMatches(d.metadata,i))throw Error("Checkout mismatch");
 if(d.payment_status!=="paid")return null;
 const p=d.payment_intent;
 if(!p||typeof p!=="object"||p.livemode!==false||p.status!=="succeeded"||p.amount!==i.amount||p.amount_received!==i.amount||p.currency!=="ghs"||!metadataMatches(p.metadata,i)||typeof p.id!=="string"||!/^pi_[A-Za-z0-9_-]+$/.test(p.id))throw Error("Payment mismatch");
 if(i.destination?(p.transfer_data?.destination!==i.destination||p.application_fee_amount!==i.commission):Boolean(p.transfer_data?.destination||p.application_fee_amount))throw Error("Unverified destination");
 // Confirm charge and balance settlement separately in provider dashboard; no paid-out claim.
 return {transaction:p.id,fee:null};
}
export function parseWebhook(c:ProviderConfig,raw:string,signature:string|null,now=Date.now()){
 if(!signature||raw.length>262144||!/^sk_test_/.test(c.secret))throw Error("Invalid signature");
 if(c.provider==="paystack"){
  const digest=createHmac("sha512",c.webhookSecret).update(raw).digest("hex");
  if(!same(signature,digest))throw Error("Invalid signature");
 }else{
  const parts=signature.split(","),times=parts.filter(x=>x.startsWith("t=")).map(x=>x.slice(2)),sigs=parts.filter(x=>x.startsWith("v1=")).map(x=>x.slice(3));
  const t=times[0];if(times.length!==1||!/^\d{1,12}$/.test(t)||Math.abs(now/1000-Number(t))>300||!sigs.some(sig=>same(sig,createHmac("sha256",c.webhookSecret).update(t+"."+raw).digest("hex"))))throw Error("Invalid signature");
 }
 const event=JSON.parse(raw);
 if(c.provider==="paystack"){
  if(event.event!=="charge.success")return null;
  if(event.data?.domain!=="test"||!validReference(event.data.reference))throw Error("Unexpected event");
  return {reference:event.data.reference as string,sessionId:event.data.reference as string};
 }
 if(event.livemode!==false||event.account)throw Error("Unexpected event");
 if(!["checkout.session.completed","checkout.session.async_payment_succeeded"].includes(event.type))return null;
 const d=event.data?.object;
 if(d?.livemode!==false||!validSession(d.id)||!validReference(d.client_reference_id))throw Error("Unexpected event");
 return {reference:d.client_reference_id as string,sessionId:d.id as string};
}
