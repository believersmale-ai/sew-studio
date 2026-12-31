import {createHash} from "node:crypto";
import type {Provider} from "@/lib/payment-readiness/policy";
export type Scope="subscription"|"freelancer";
export type Release={id:string;provider:Provider;scope:Scope;merchant_id:string;mobile_money:boolean;commission_bps:number;commercial_evidence:string;legal_evidence:string;merchant_evidence:string;sandbox_evidence:string;webhook_evidence:string;refund_evidence:string;prices_hash:string;key_hash:string;approval_hash:string;enabled_at:Date|null;disabled_at:Date|null};
export type Secret={key:string;webhook:string};
export const uuid=(v:unknown):v is string=>typeof v==="string"&&/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(v);
export const reference=(v:unknown):v is string=>typeof v==="string"&&/^sc-[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(v);
export const sha=(s:string)=>createHash("sha256").update(s).digest("hex");
const refs=["commercial_evidence","legal_evidence","merchant_evidence","sandbox_evidence","webhook_evidence","refund_evidence"] as const;
export const isProvider=(v:unknown):v is Provider=>v==="paystack"||v==="stripe";
export const isScope=(v:unknown):v is Scope=>v==="subscription"||v==="freelancer";
export const isChannel=(v:unknown):v is "card"|"mobile_money"=>v==="card"||v==="mobile_money";
export const evidence=(v:unknown):v is string=>typeof v==="string"&&v.trim().length>=8&&v.length<=150&&!/[\r\n<>]/.test(v);
export function draftValid(b:Record<string,unknown>){
 return isProvider(b.provider)&&isScope(b.scope)&&typeof b.merchant_id==="string"&&
  (b.provider==="paystack"?/^ps_[0-9]{3,18}$/.test(b.merchant_id):/^acct_[A-Za-z0-9]{5,80}$/.test(b.merchant_id))&&
  typeof b.mobile_money==="boolean"&&(!b.mobile_money||b.provider==="paystack")&&
  Number.isInteger(b.commission_bps)&&(b.scope==="subscription"?b.commission_bps===0:(b.commission_bps as number)>=500&&(b.commission_bps as number)<=800)&&refs.every(k=>evidence(b[k]));
}
export function keyHash(s:Secret){return sha(JSON.stringify([s.key,s.webhook]));}
export function approvalHash(r:Omit<Release,"approval_hash"|"enabled_at"|"disabled_at">){
 return sha(JSON.stringify([r.id,r.provider,r.scope,r.merchant_id,r.mobile_money,r.commission_bps,...refs.map(k=>r[k]),r.prices_hash,r.key_hash]));
}
export function authorised(r:Release,secret:Secret,pricesHash:string,env:NodeJS.ProcessEnv=process.env,allowDisabled=false){
 // The server operator must separately attest the exact immutable release ID+hash,
 // after independent CEO/legal/merchant/test approval. No key-only activation.
 return env.SEW_COMMERCIAL_ONLINE_ALLOWED==="1"&&
  !!secret.key&&/^sk_live_[A-Za-z0-9_-]{8,250}$/.test(secret.key)&&
  keyHash(secret)===r.key_hash&&approvalHash(r)===r.approval_hash&&r.prices_hash===pricesHash&&
  (env.SEW_COMMERCIAL_APPROVED_RELEASES??"").split(",").map(v=>v.trim()).includes(r.id+":"+r.approval_hash)&&
  (!r.disabled_at)&&(allowDisabled||r.enabled_at!==null);
}
export function commissionMinor(amount:number,bps:number){if(!Number.isSafeInteger(amount)||amount<100||amount>100000000||!Number.isInteger(bps)||bps<500||bps>800)throw Error("Invalid amount");const n=Math.floor((amount*bps+5000)/10000);if(n<=0||n>=amount)throw Error("Invalid allocation");return n;}
export function coverage(now:Date,cycle:"monthly"|"annual"){
 const start=new Date(Date.UTC(now.getUTCFullYear(),now.getUTCMonth(),now.getUTCDate()));
 const m=start.getUTCMonth()+(cycle==="annual"?12:1),last=new Date(Date.UTC(start.getUTCFullYear(),m+1,0)).getUTCDate();
 const end=new Date(Date.UTC(start.getUTCFullYear(),m,Math.min(start.getUTCDate(),last)));
 return {start:start.toISOString().slice(0,10),end:end.toISOString().slice(0,10)};
}
