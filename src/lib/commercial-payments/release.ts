import {randomUUID} from "node:crypto";
import {getPool} from "@/lib/db/pool";
import {decryptSecret} from "@/lib/integration-settings";
import type {Provider} from "@/lib/payment-readiness/policy";
import {approvalHash,authorised,draftValid,isProvider,isScope,evidence,keyHash,sha,uuid,type Release,type Secret,type Scope} from "./policy";
export async function secrets(provider:Provider):Promise<Secret|null>{
 if(!process.env.SETTINGS_ENCRYPTION_KEY||process.env.SETTINGS_ENCRYPTION_KEY.length<32)return null;
 const keys=provider==="paystack"?["commercial_paystack_secret"]:["commercial_stripe_secret","commercial_stripe_webhook_secret"];
 const {rows}=await getPool().query("select key,value,is_secret from public.system_integration_settings where key=any($1::text[])",[keys]);
 const vals=new Map<string,string>();for(const row of rows){if(row.is_secret&&typeof row.value==="string"){const v=decryptSecret(row.value);if(v)vals.set(row.key,v);}}
 const key=vals.get(keys[0])??"",webhook=provider==="paystack"?key:vals.get(keys[1])??"";
 if(!/^sk_live_[A-Za-z0-9_-]{8,250}$/.test(key)||(provider==="stripe"&&!/^whsec_[A-Za-z0-9_-]{8,250}$/.test(webhook)))return null;
 return {key,webhook};
}
export async function priceHash(scope:Scope){
 if(scope==="freelancer")return sha("one-time-marketplace-company-fee-policy-v1");
 const {rows}=await getPool().query(`select plan,cycle,amount_minor::text,enabled from private.subscription_prices union all select 'academy',cycle,amount_minor::text,enabled from private.academy_addon_prices order by 1,2`);
 if(!rows.some(r=>r.enabled===true))return null;
 return sha(JSON.stringify(rows));
}
export async function getRelease(provider:Provider,scope:Scope,channel:"card"|"mobile_money"){
 try{
  const {rows}=await getPool().query("select * from private.commercial_payment_releases where provider=$1 and scope=$2 and enabled_at is not null and disabled_at is null",[provider,scope]);
  if(rows.length!==1)return null;
  const r=rows[0] as Release,s=await secrets(provider),prices=await priceHash(scope);
  if(!s||!prices||!authorised(r,s,prices)||channel==="mobile_money"&&!r.mobile_money)return null;
  return {r,s};
 }catch{return null;}
}
export async function publicCommercialStatus(){
 if(process.env.SEW_COMMERCIAL_ONLINE_ALLOWED!=="1")return {enabled:false,paystack:false,stripe:false};
 const [p1,p2,s1,s2]=await Promise.all([getRelease("paystack","subscription","card"),getRelease("paystack","freelancer","card"),getRelease("stripe","subscription","card"),getRelease("stripe","freelancer","card")]);
 return {enabled:!!(p1||p2||s1||s2),paystack:!!(p1||p2),stripe:!!(s1||s2)};
}
export async function releaseReadiness(){
 const {rows}=await getPool().query("select * from private.commercial_payment_releases order by staged_at desc limit 30");
 const releases=await Promise.all((rows as Release[]).map(async r=>{
  const secret=await secrets(r.provider),prices=await priceHash(r.scope);
  const permit=!!(secret&&prices&&authorised(r,secret,prices,process.env,true));
  return {id:r.id,provider:r.provider,scope:r.scope,commissionBps:r.commission_bps,channel:r.mobile_money?"Card and Mobile Money":"Card",status:r.disabled_at?"Disabled":r.enabled_at&&permit?"Enabled":r.enabled_at?"Blocked by configuration change":permit?"Authorised for explicit activation":"Awaiting independent approval",canEnable:permit&&!r.enabled_at,approvalHash:r.approval_hash};
 }));
 const recipients=(await getPool().query("select id,provider,freelancer_id::text,revoked_at is not null as revoked,mobile_money from private.commercial_payment_recipients order by verified_at desc limit 75")).rows;
 return {releases,recipients,credentials:{paystack:!!await secrets("paystack"),stripe:!!await secrets("stripe")}};
}
export async function stageRelease(adminId:string,b:Record<string,unknown>){
 if(!draftValid(b)||!isProvider(b.provider)||!isScope(b.scope))return null;
 const s=await secrets(b.provider),prices=await priceHash(b.scope);
 if(!s||!prices)return null;
 const core={id:randomUUID(),provider:b.provider,scope:b.scope,merchant_id:String(b.merchant_id),mobile_money:Boolean(b.mobile_money),commission_bps:Number(b.commission_bps),commercial_evidence:String(b.commercial_evidence).trim(),legal_evidence:String(b.legal_evidence).trim(),merchant_evidence:String(b.merchant_evidence).trim(),sandbox_evidence:String(b.sandbox_evidence).trim(),webhook_evidence:String(b.webhook_evidence).trim(),refund_evidence:String(b.refund_evidence).trim(),prices_hash:prices,key_hash:keyHash(s)};
 const fingerprint=approvalHash(core);
 await getPool().query("insert into private.commercial_payment_releases(id,provider,scope,merchant_id,mobile_money,commission_bps,commercial_evidence,legal_evidence,merchant_evidence,sandbox_evidence,webhook_evidence,refund_evidence,prices_hash,key_hash,approval_hash,staged_by) values($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16)",[core.id,core.provider,core.scope,core.merchant_id,core.mobile_money,core.commission_bps,core.commercial_evidence,core.legal_evidence,core.merchant_evidence,core.sandbox_evidence,core.webhook_evidence,core.refund_evidence,prices,core.key_hash,fingerprint,adminId]);
 return {id:core.id,approvalHash:fingerprint};
}
export async function changeRelease(adminId:string,id:string,enable:boolean){
 if(!uuid(id))return false;
 if(!enable)return !!(await getPool().query("update private.commercial_payment_releases set disabled_at=now() where id=$1 and disabled_at is null returning id",[id])).rowCount;
 const row=(await getPool().query("select * from private.commercial_payment_releases where id=$1 and enabled_at is null and disabled_at is null",[id])).rows[0] as Release|undefined;
 if(!row)return false;const s=await secrets(row.provider),prices=await priceHash(row.scope);
 if(!s||!prices||!authorised(row,s,prices,process.env,true))return false;
 return !!(await getPool().query("update private.commercial_payment_releases set enabled_at=now(),enabled_by=$2 where id=$1 and enabled_at is null and disabled_at is null returning id",[id,adminId])).rowCount;
}
export async function stageRecipient(adminId:string,b:Record<string,unknown>){
 if(!uuid(b.releaseId)||!uuid(b.freelancerId)||typeof b.destination!=="string"||!evidence(b.evidence)||typeof b.mobileMoney!=="boolean")return false;
 const r=(await getPool().query("select * from private.commercial_payment_releases where id=$1 and scope='freelancer' and disabled_at is null",[b.releaseId])).rows[0] as Release|undefined;
 if(!r||!(r.provider==="paystack"?/^ACCT_[A-Za-z0-9_-]{5,100}$/.test(b.destination):/^acct_[A-Za-z0-9]{5,80}$/.test(b.destination))||b.mobileMoney&&!r.mobile_money)return false;
 // Record an operator-confirmed alias, never accept routing/bank numbers from the payer.
 const out=await getPool().query("insert into private.commercial_payment_recipients(provider,freelancer_id,merchant_id,destination,evidence,mobile_money,verified_by) select $1,f.id,$2,$3,$4,$5,$6 from public.freelancer_profiles f where f.id=$7 returning id",[r.provider,r.merchant_id,b.destination,b.evidence,b.mobileMoney,adminId,b.freelancerId]);
 return out.rowCount===1;
}

export async function revokeRecipient(id:string){if(!uuid(id))return false;return !!(await getPool().query("update private.commercial_payment_recipients set revoked_at=now() where id=$1 and revoked_at is null returning id",[id])).rowCount;}
