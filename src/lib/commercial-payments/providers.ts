import {createHmac,timingSafeEqual} from "node:crypto";
import {reference,keyHash,type Release,type Secret,type Scope} from "./policy";
import type {Provider} from "@/lib/payment-readiness/policy";
type Json=Record<string,any>;
type Requester=typeof fetch;
export type CommercialIntent={id:string;reference:string;provider:Provider;kind:Scope;amount_minor:number;commission_minor:number;channel:"card"|"mobile_money";currency:"GHS";destination:string|null;release_id:string};
const origin="https://www.sewsiness.com";
const safeEqual=(a:string,b:string)=>{if(!/^[a-f0-9]+$/i.test(a)||a.length!==b.length)return false;const x=Buffer.from(a,"hex"),y=Buffer.from(b,"hex");return x.length===y.length&&timingSafeEqual(x,y);};
function validSession(v:unknown):v is string{return typeof v==="string"&&/^cs_live_[A-Za-z0-9_-]{5,200}$/.test(v);}
function assertBound(r:Release,s:Secret,i:CommercialIntent){
 if(!reference(i.reference)||r.id!==i.release_id||r.provider!==i.provider||r.scope!==i.kind||keyHash(s)!==r.key_hash||!Number.isSafeInteger(i.amount_minor)||i.amount_minor<100||i.currency!=="GHS"||i.channel==="mobile_money"&&!r.mobile_money||i.kind==="freelancer"&&!i.destination||i.kind==="subscription"&&i.destination)throw Error("Invalid approved payment binding");
}
const meta=(i:CommercialIntent)=>({commerce:"1",reference:i.reference,invoice:i.id,release:i.release_id,purpose:i.kind,channel:i.channel});
function matching(value:unknown,i:CommercialIntent){
 if(typeof value==="string")try{value=JSON.parse(value);}catch{return false;}
 return !!value&&typeof value==="object"&&!Array.isArray(value)&&Object.entries(meta(i)).every(([k,v])=>(value as Record<string,unknown>)[k]===v);
}
function checkout(value:unknown,hostname:string){
 if(typeof value!=="string"||value.length>3000)throw Error("Invalid provider checkout");
 const u=new URL(value);if(u.protocol!=="https:"||u.hostname!==hostname||u.port||u.username||u.password)throw Error("Invalid provider checkout");
 return value;
}
async function ask(r:Release,s:Secret,path:string,body:object|undefined,requester:Requester,idempotency?:string):Promise<Json>{
 if(!/^sk_live_[A-Za-z0-9_-]{8,250}$/.test(s.key)||keyHash(s)!==r.key_hash)throw Error("No approved commercial key");
 const pay=r.provider==="paystack",headers:Record<string,string>={Authorization:"Bearer "+s.key};
 let data:string|undefined;
 if(body){headers["Content-Type"]=pay?"application/json":"application/x-www-form-urlencoded";data=pay?JSON.stringify(body):new URLSearchParams(body as Record<string,string>).toString();}
 if(!pay&&idempotency)headers["Idempotency-Key"]=idempotency;
 const resp=await requester((pay?"https://api.paystack.co":"https://api.stripe.com/v1")+path,{method:body?"POST":"GET",headers,body:data,redirect:"error",cache:"no-store",signal:AbortSignal.timeout(12000)});
 const d=await resp.json().catch(()=>null);if(!resp.ok||!d||pay&&d.status!==true)throw Error("Provider unavailable");
 return pay?d.data:d;
}
async function stripeAccount(r:Release,s:Secret,recipient:string|null,f:Requester){
 const a=await ask(r,s,"/account",undefined,f);
 if(a.id!==r.merchant_id||a.charges_enabled!==true)throw Error("Company account failed verification");
 if(recipient){const d=await ask(r,s,"/accounts/"+encodeURIComponent(recipient),undefined,f);if(d.id!==recipient||d.country!==a.country||d.payouts_enabled!==true||d.capabilities?.transfers!=="active")throw Error("Connected recipient not eligible");}
}
export async function startCommercial(r:Release,s:Secret,i:CommercialIntent,email:string,f:Requester=fetch){
 assertBound(r,s,i);if(!r.enabled_at||r.disabled_at)throw Error("Live initiation disabled");
 if(!/^\S+@\S+\.\S+$/.test(email)||email.length>254)throw Error("Invalid authorised payer");
 const metadata=meta(i);
 if(r.provider==="paystack"){
  if(i.destination){
   const sub=await ask(r,s,"/subaccount/"+encodeURIComponent(i.destination),undefined,f);
   if(sub.subaccount_code!==i.destination||sub.active!==true||sub.is_verified!==true||sub.domain!=="live"||sub.currency!=="GHS"||"ps_"+String(sub.integration)!==r.merchant_id)throw Error("Company or recipient verification failed");
  }
  const d=await ask(r,s,"/transaction/initialize",{email,amount:String(i.amount_minor),currency:"GHS",reference:i.reference,channels:[i.channel],metadata:JSON.stringify(metadata),callback_url:origin+"/app",...(i.destination?{subaccount:i.destination,transaction_charge:i.commission_minor,bearer:"account"}:{})},f);
  if(d.reference!==i.reference)throw Error("Reference mismatch");
  return {session:i.reference,url:checkout(d.authorization_url,"checkout.paystack.com")};
 }
 await stripeAccount(r,s,i.destination,f);
 const fields:Record<string,string>={mode:"payment","payment_method_types[0]":"card","line_items[0][price_data][currency]":"ghs","line_items[0][price_data][product_data][name]":i.kind==="subscription"?"Sewsiness one-time studio plan payment":"Sewsiness marketplace job payment","line_items[0][price_data][unit_amount]":String(i.amount_minor),"line_items[0][quantity]":"1",client_reference_id:i.reference,customer_email:email,success_url:origin+"/app",cancel_url:origin+"/app"};
 for(const [k,v] of Object.entries(metadata)){fields["metadata["+k+"]"]=v;fields["payment_intent_data[metadata]["+k+"]"]=v;}
 if(i.destination){fields["payment_intent_data[transfer_data][destination]"]=i.destination;fields["payment_intent_data[application_fee_amount]"]=String(i.commission_minor);}
 const d=await ask(r,s,"/checkout/sessions",fields,f,i.reference);
 if(d.livemode!==true||!validSession(d.id))throw Error("Unexpected checkout mode");
 return {session:d.id,url:checkout(d.url,"checkout.stripe.com")};
}
export async function verifyCommercial(r:Release,s:Secret,i:CommercialIntent,session:string,f:Requester=fetch){
 assertBound(r,s,i);
 if(r.provider==="paystack"){
  if(session!==i.reference)throw Error("Reference mismatch");
  const d=await ask(r,s,"/transaction/verify/"+encodeURIComponent(i.reference),undefined,f);
  if(d.domain!=="live"||d.reference!==i.reference||d.amount!==i.amount_minor||d.currency!=="GHS"||d.channel!==i.channel||!matching(d.metadata,i))throw Error("Payment mismatch");
  if(d.status!=="success")return null;
  const tx=typeof d.id==="string"&&/^\d{1,20}$/.test(d.id)?d.id:Number.isSafeInteger(d.id)&&d.id>0?String(d.id):null;
  if(!tx||!Number.isSafeInteger(d.fees)||d.fees<0||d.fees>i.amount_minor)throw Error("Invalid provider receipt");
  if(i.destination){const f=d.fees_split;if(d.subaccount?.subaccount_code!==i.destination||!f||f.paystack!==d.fees||f.subaccount!==i.amount_minor-i.commission_minor||f.integration!==i.commission_minor-d.fees||f.integration<0)throw Error("Unverified settlement allocation");}
  else if(d.subaccount?.subaccount_code)throw Error("Unexpected split");
  return {transaction:tx,fee:Number(d.fees)};
 }
 if(!validSession(session))throw Error("Invalid Checkout session");
 await stripeAccount(r,s,i.destination,f);
 const d=await ask(r,s,"/checkout/sessions/"+encodeURIComponent(session)+"?expand%5B%5D=payment_intent",undefined,f);
 if(d.id!==session||d.livemode!==true||d.client_reference_id!==i.reference||d.mode!=="payment"||d.amount_total!==i.amount_minor||d.currency!=="ghs"||!matching(d.metadata,i))throw Error("Payment mismatch");
 if(d.payment_status!=="paid")return null;
 const p=d.payment_intent;
 if(!p||p.livemode!==true||p.status!=="succeeded"||p.amount!==i.amount_minor||p.amount_received!==i.amount_minor||p.currency!=="ghs"||typeof p.id!=="string"||!/^pi_[A-Za-z0-9_-]{5,200}$/.test(p.id)||!matching(p.metadata,i))throw Error("Payment proof mismatch");
 if(i.destination?(p.transfer_data?.destination!==i.destination||p.application_fee_amount!==i.commission_minor):!!(p.transfer_data?.destination||p.application_fee_amount))throw Error("Unverified destination");
 return {transaction:p.id as string,fee:null};
}
export function signedCommercialEvent(provider:Provider,s:Secret,raw:string,signature:string|null,now=Date.now()){
 if(!signature||raw.length>262144||!/^sk_live_/.test(s.key))throw Error("Invalid event");
 if(provider==="paystack"){
  if(!safeEqual(signature,createHmac("sha512",s.webhook).update(raw).digest("hex")))throw Error("Invalid signature");
 }else{
  const parts=signature.split(","),t=parts.filter(v=>v.startsWith("t=")).map(v=>v.slice(2)),sig=parts.filter(v=>v.startsWith("v1=")).map(v=>v.slice(3));
  if(t.length!==1||!/^\d{1,12}$/.test(t[0])||Math.abs(now/1000-Number(t[0]))>300||!sig.some(v=>safeEqual(v,createHmac("sha256",s.webhook).update(t[0]+"."+raw).digest("hex"))))throw Error("Invalid signature");
 }
 const e=JSON.parse(raw),d=provider==="paystack"?e.data:e.data?.object;
 if(provider==="stripe"&&(e.livemode!==true||e.account))throw Error("Not an authorised platform event");
 if(provider==="paystack"&&e.event==="charge.success"&&d?.domain==="live"&&reference(d.reference))return {kind:"paid" as const,reference:d.reference as string,session:d.reference as string};
 if(provider==="stripe"&&["checkout.session.completed","checkout.session.async_payment_succeeded"].includes(e.type)&&d?.livemode===true&&reference(d.client_reference_id)&&validSession(d.id))return {kind:"paid" as const,reference:d.client_reference_id as string,session:d.id as string};
 // Signed provider refund/dispute events are REVIEW signals only. No debit,
 // refund, payout reversal or entitlement change happens from an event.
 if(provider==="paystack"&&/^(refund\.|charge\.dispute\.)/.test(String(e.event))){
  const tx=d?.transaction?.id??d?.transaction;
  if((typeof tx==="string"&&/^\d{1,20}$/.test(tx))||(Number.isSafeInteger(tx)&&tx>0))return {kind:"exception" as const,transaction:String(tx),category:String(e.event).startsWith("refund.")?"refund" as const:"dispute" as const};
 }
 if(provider==="stripe"&&(/^(refund\.|charge\.dispute\.)/.test(String(e.type))||e.type==="charge.refunded")&&typeof d?.payment_intent==="string"&&/^pi_[A-Za-z0-9_-]+$/.test(d.payment_intent))return {kind:"exception" as const,transaction:d.payment_intent as string,category:String(e.type).startsWith("charge.dispute")?"dispute" as const:"refund" as const};
 return null;
}
