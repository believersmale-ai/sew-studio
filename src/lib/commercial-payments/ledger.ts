import {randomUUID} from "node:crypto";
import {getPool} from "@/lib/db/pool";
import type {TenantContext} from "@/lib/db/session";
import {getRelease,secrets} from "./release";
import {commissionMinor,coverage,isChannel,isProvider,keyHash,reference,sha,uuid,type Release,type Scope} from "./policy";
import {startCommercial,verifyCommercial,type CommercialIntent} from "./providers";
import type {Provider} from "@/lib/payment-readiness/policy";
type Row=CommercialIntent&{shop_id:string;owner_id:string;state:string;provider_session:string|null;provider_transaction:string|null;checkout_url:string|null;plan:string|null;cycle:string|null;period_start:string|null;period_end:string|null};
const safe=(r:Row)=>({reference:r.reference,provider:r.provider,kind:r.kind,state:r.state,amountMinor:Number(r.amount_minor),commissionMinor:Number(r.commission_minor),currency:r.currency,plan:r.plan,cycle:r.cycle,periodStart:r.period_start,periodEnd:r.period_end,authorizationUrl:r.state==="checkout_ready"?r.checkout_url:null});
const asIntent=(r:Row):CommercialIntent=>({...r,amount_minor:Number(r.amount_minor),commission_minor:Number(r.commission_minor)});
type Price={kind:"subscription";plan:"pro"|"enterprise"|"academy";cycle:"monthly"|"annual";amount:number;commission:0;periodStart:string;periodEnd:string};
type Job={kind:"freelancer";jobId:string;freelancerId:string;amount:number;commission:number;destination:string;recipientId:string};
type Quote=Price|Job;
async function quote(ctx:TenantContext,kind:Scope,b:Record<string,unknown>,r:Release):Promise<Quote|null>{
 if(ctx.role!=="madam"||!isChannel(b.channel))return null;
 const pool=getPool();
 if(kind==="subscription"){
  const plan=b.plan,cycle=b.cycle;
  if(plan!=="pro"&&plan!=="enterprise"&&plan!=="academy"||cycle!=="monthly"&&cycle!=="annual")return null;
  const shop=(await pool.query("select plan,academy_paid_until from public.shops where id=$1 and suspended_at is null",[ctx.shopId])).rows[0];
  if(!shop||shop.plan==="enterprise"&&plan!=="enterprise"||plan==="academy"&&shop.plan!=="pro")return null;
  const p=(await pool.query(plan==="academy"?"select amount_minor from private.academy_addon_prices where cycle=$1 and enabled":"select amount_minor from private.subscription_prices where cycle=$1 and plan=$2 and enabled",plan==="academy"?[cycle]:[cycle,plan])).rows[0];
  const amount=Number(p?.amount_minor);if(!Number.isSafeInteger(amount)||amount<100||amount>100000000)return null;
  const dates=coverage(new Date(),cycle);
  // Never take a second payment for overlapping already-recorded service.
  const covered=await pool.query(`select 1 from private.subscription_payments where shop_id=$1 and period_end>$2::date and (plan=$3 or plan='enterprise' and $3='pro')
   union all select 1 from private.commercial_payment_intents where shop_id=$1 and kind='subscription' and period_end>$2::date and state in ('verified_review','reconciled','exception_review') limit 1`,[ctx.shopId,dates.start,plan]);
  if(covered.rowCount)return null;
  if(plan==="academy"&&shop.academy_paid_until&&Date.parse(shop.academy_paid_until)>Date.now())return null;
  return {kind,plan,cycle,amount,commission:0,periodStart:dates.start,periodEnd:dates.end};
 }
 if(!uuid(b.jobId))return null;
 const row=(await pool.query(`select o.job_id,o.freelancer_id,o.amount_minor,a.id recipient_id,a.destination
 from private.commercial_job_origins o join public.freelance_jobs j on j.id=o.job_id and j.shop_id=o.shop_id and j.freelancer_id=o.freelancer_id and j.cost*100=o.amount_minor
 join public.settings st on st.shop_id=j.shop_id and st.currency='GHS'
 join private.commercial_payment_recipients a on a.freelancer_id=o.freelancer_id and a.provider=$3 and a.merchant_id=$4 and a.revoked_at is null and (not $5 or a.mobile_money)
 where o.job_id=$1 and o.shop_id=$2 and j.status='Delivered'`,[b.jobId,ctx.shopId,r.provider,r.merchant_id,b.channel==="mobile_money"])).rows[0];
 if(!row)return null;
 const amount=Number(row.amount_minor);try{return {kind,jobId:row.job_id,freelancerId:row.freelancer_id,amount,commission:commissionMinor(amount,r.commission_bps),destination:row.destination,recipientId:row.recipient_id};}catch{return null;}
}
export async function getQuote(ctx:TenantContext,kind:Scope,b:Record<string,unknown>){
 if(ctx.role!=="madam"||!isProvider(b.provider)||!isChannel(b.channel))return null;
 const gate=await getRelease(b.provider,kind,b.channel);if(!gate)return null;
 const q=await quote(ctx,kind,b,gate.r);if(!q)return null;
 return {amountMinor:q.amount,commissionMinor:q.commission,currency:"GHS",provider:b.provider,channel:b.channel,...(q.kind==="subscription"?{plan:q.plan,cycle:q.cycle,periodStart:q.periodStart,periodEnd:q.periodEnd,activation:"Finance review after verified receipt"}:{jobId:q.jobId,settlement:"Provider allocation; settlement requires reconciliation"})};
}
export async function createCheckout(ctx:TenantContext,kind:Scope,b:Record<string,unknown>){
 if(ctx.role!=="madam"||!isProvider(b.provider)||!isChannel(b.channel)||!uuid(b.requestKey)||b.confirmation!=="PAY_ONCE"||!Number.isSafeInteger(b.expectedAmountMinor))return {status:400,data:{error:"Authorised owner, confirmed one-time amount and payment choice required."}};
 const gate=await getRelease(b.provider,kind,b.channel);if(!gate)return {status:503,data:{error:"Online billing remains disabled pending merchant and release approval."}};
 const pool=getPool();
 const existing=(await pool.query("select * from private.commercial_payment_intents where shop_id=$1 and request_key=$2 and owner_id=$3",[ctx.shopId,b.requestKey,ctx.userId])).rows[0] as Row|undefined;
 if(existing){
  if(existing.provider!==b.provider||existing.channel!==b.channel||existing.kind!==kind||Number(existing.amount_minor)!==b.expectedAmountMinor||(kind==="subscription"?existing.plan!==b.plan||existing.cycle!==b.cycle:(existing as Row&{job_id:string}).job_id!==b.jobId))return {status:409,data:{error:"Request already used."}};
  return {status:existing.state==="checkout_ready"?200:409,data:safe(existing)};
 }
 const q=await quote(ctx,kind,b,gate.r);if(!q||q.amount!==b.expectedAmountMinor)return {status:409,data:{error:"Payment or confirmed amount changed. Request a fresh quote."}};
 let row:Row;
 try{
 const id=randomUUID(),ref="sc-"+randomUUID(),common=[id,ref,b.requestKey,gate.r.id,ctx.shopId,ctx.userId,b.provider,kind,b.channel,q.amount,q.commission];
 const result=q.kind==="subscription"?await pool.query(`insert into private.commercial_payment_intents(id,reference,request_key,release_id,shop_id,owner_id,provider,kind,channel,currency,amount_minor,commission_minor,plan,cycle,period_start,period_end)
  values($1,$2,$3,$4,$5,$6,$7,$8,$9,'GHS',$10,$11,$12,$13,$14,$15) returning *`,[...common,q.plan,q.cycle,q.periodStart,q.periodEnd]):
 await pool.query(`insert into private.commercial_payment_intents(id,reference,request_key,release_id,shop_id,owner_id,provider,kind,channel,currency,amount_minor,commission_minor,job_id,freelancer_id,recipient_id,destination)
  values($1,$2,$3,$4,$5,$6,$7,$8,$9,'GHS',$10,$11,$12,$13,$14,$15) returning *`,[...common,q.jobId,q.freelancerId,q.recipientId,q.destination]);
 row=result.rows[0] as Row;
 }catch{return {status:409,data:{error:"An unresolved payment already exists. Review it before another checkout."}};}
 // Recheck release and exact subject before touching the processor. If any
 // configuration changed, the claimed reference stays unresolved, not retried.
 try{
 const still=await getRelease(b.provider,kind,b.channel),fresh=still&&await quote(ctx,kind,b,still.r);
 if(!still||still.r.id!==row.release_id||!fresh||fresh.amount!==q.amount||fresh.commission!==q.commission||(fresh.kind==="freelancer"&&q.kind==="freelancer"&&fresh.recipientId!==q.recipientId))throw Error("Payment configuration changed");
 const result=await startCommercial(still.r,still.s,asIntent(row),ctx.email);
 const saved=(await pool.query("update private.commercial_payment_intents set state='checkout_ready',provider_session=$2,checkout_url=$3 where reference=$1 and state='claimed' returning *",[row.reference,result.session,result.url])).rows[0] as Row|undefined;
 return saved?{status:201,data:safe(saved)}:{status:409,data:{reference:row.reference,error:"Payment state changed. Verify the existing reference."}};
 }catch{return {status:502,data:{reference:row.reference,error:"Checkout uncertain. Do not create another payment; retain and verify this reference."}};}
}
export async function listCommercial(ctx:TenantContext){
 if(ctx.role!=="madam")return [];
 const {rows}=await getPool().query("select * from private.commercial_payment_intents where shop_id=$1 order by created_at desc limit 50",[ctx.shopId]);return (rows as Row[]).map(r=>({...safe(r),authorizationUrl:null}));
}
export async function verifyReference(provider:Provider,ref:string,session?:string,ctx?:TenantContext){
 if(!reference(ref)||ctx&&ctx.role!=="madam")return false;
 const pool=getPool(),row=(await pool.query("select * from private.commercial_payment_intents where provider=$1 and reference=$2 and ($3::uuid is null or shop_id=$3)",[provider,ref,ctx?.shopId??null])).rows[0] as Row|undefined;
 if(!row)return false;
 if(["verified_review","reconciled","exception_review"].includes(row.state))return !!row.provider_transaction&&(!session||session===row.provider_session);
 const r=(await pool.query("select * from private.commercial_payment_releases where id=$1",[row.release_id])).rows[0] as Release|undefined,s=await secrets(provider);
 // Disabling new payments does not discard outstanding receipts. A changed
 // credential blocks reconciliation for finance review rather than guessing.
 if(!r||!s||keyHash(s)!==r.key_hash||!r.enabled_at)return false;
 const sid=session??row.provider_session??(provider==="paystack"?ref:null);
 if(!sid||row.provider_session&&row.provider_session!==sid)return false;
 const proof=await verifyCommercial(r,s,asIntent(row),sid);if(!proof)return false;
 const client=await pool.connect();try{
 await client.query("begin");await client.query("select pg_advisory_xact_lock(hashtextextended($1,17))",[provider+":"+proof.transaction]);
 const updated=await client.query(`update private.commercial_payment_intents set state=case when exists(select 1 from private.commercial_payment_exceptions e where e.provider=private.commercial_payment_intents.provider and e.provider_transaction=$3) then 'exception_review' else 'verified_review' end,provider_session=coalesce(provider_session,$2),provider_transaction=$3,processor_fee_minor=$4,verified_at=now(),checkout_url=null
 where id=$1 and state in ('claimed','checkout_ready') and (provider_session is null or provider_session=$2) returning id`,[row.id,sid,proof.transaction,proof.fee]);
 await client.query("update private.commercial_payment_exceptions set intent_id=$1 where provider=$2 and provider_transaction=$3 and intent_id is null",[row.id,provider,proof.transaction]);
 const verified=updated.rowCount===1||!!(await client.query("select 1 from private.commercial_payment_intents where id=$1 and provider_transaction=$2 and provider_session=$3 and verified_at is not null",[row.id,proof.transaction,sid])).rowCount;
 await client.query("commit");return verified;
 }catch(err){await client.query("rollback");throw err;}finally{client.release();}
}
export async function recordException(provider:Provider,transaction:string,category:"refund"|"dispute",raw:string){
 const pool=getPool(),c=await pool.connect();try{
 await c.query("begin");await c.query("select pg_advisory_xact_lock(hashtextextended($1,17))",[provider+":"+transaction]);const r=(await c.query("select id from private.commercial_payment_intents where provider=$1 and provider_transaction=$2 for update",[provider,transaction])).rows[0];
 await c.query("insert into private.commercial_payment_exceptions(intent_id,provider,provider_transaction,event_digest,category) values($1,$2,$3,$4,$5) on conflict(event_digest) do nothing",[r?.id??null,provider,transaction,sha(raw),category]);if(r)await c.query("update private.commercial_payment_intents set state='exception_review',checkout_url=null where id=$1",[r.id]);
 await c.query("commit");
 }catch(err){await c.query("rollback");throw err;}finally{c.release();}
}
export async function financeQueue(){
 const {rows}=await getPool().query("select reference,shop_id::text,kind,provider,currency,amount_minor::text,commission_minor::text,processor_fee_minor::text,state,plan,cycle,period_start::text,period_end::text,created_at::text from private.commercial_payment_intents order by created_at desc limit 100");
 return rows;
}
export async function reconcileReceipt(adminId:string,ref:string,note:string){
 if(!reference(ref)||typeof note!=="string"||note.trim().length<8||note.length>300)return false;
 const c=await getPool().connect();
 try{
 await c.query("begin");const row=(await c.query("select * from private.commercial_payment_intents where reference=$1 and state='verified_review' for update",[ref])).rows[0];
 if(!row){await c.query("rollback");return false;}
 // Review confirms actual provider finance/settlement evidence. A receipt
 // and coverage are recorded; paid-plan entitlement is still explicit
 // administration because legacy Pro/Enterprise assignment lacks expiry.
 if(row.kind==="subscription"){
  await c.query("insert into private.subscription_payments(shop_id,plan,amount_minor,currency,reference,paid_at,period_start,period_end,recorded_by) values($1,$2,$3,'GHS',$4,$5,$6,$7,$8)",[row.shop_id,row.plan,row.amount_minor,row.reference,row.verified_at,row.period_start,row.period_end,adminId]);
 }
 await c.query("update private.commercial_payment_intents set state='reconciled',reviewed_by=$2,review_note=$3,review_at=now() where id=$1",[row.id,adminId,note.trim()]);
 // Paying the provider is not proof that the recipient has received the
 // proceeds. Finance review has recorded evidence before allowing Paid.
 if(row.kind==="freelancer"){
 const result=await c.query("update public.freelance_jobs set status='Paid' where id=$1 and shop_id=$2 and freelancer_id=$3 and status='Delivered' and cost*100=$4 returning id",[row.job_id,row.shop_id,row.freelancer_id,row.amount_minor]);
 if(result.rowCount!==1)throw Error("Original job no longer matches receipt");
 }
 await c.query("commit");return true;
 }catch{await c.query("rollback");return false;}finally{c.release();}
}
