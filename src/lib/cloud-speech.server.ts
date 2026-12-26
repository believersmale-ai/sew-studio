import {randomUUID} from "node:crypto";
import {getPool} from "@/lib/db/pool";
import type {TenantContext} from "@/lib/db/session";
import {getPlanEntitlements} from "@/lib/plans";
import {styleConfiguration,StyleProviderError} from "@/lib/style-assist-provider";
import {cloudSpeechApproved,CLOUD_SPEECH_MODEL,SPEECH_PLATFORM_LIMIT,SPEECH_STUDIO_LIMIT,validateCanonicalWav} from "@/lib/cloud-speech-policy";
import {sharedFreeBudget} from "@/lib/cloud-speech-budget.server";
import type {Pool} from "pg";
type Config=Awaited<ReturnType<typeof styleConfiguration>>;
export function cloudSpeechReady(config:Config){return cloudSpeechApproved(config,process.env);}
type Queryable=Pick<Pool,"query">;
async function authorized(db:Queryable,ctx:TenantContext){
 const {rows}=await db.query(`select p.role,s.plan,s.trial_ends_at,s.academy_paid_until,
 coalesce(m.enabled,true) as menu_enabled,a.can_view,a.can_edit
 from public.profiles p join public.shops s on p.shop_id=s.id
 join public.studio_memberships sm on sm.user_id=p.id and sm.shop_id=s.id
 left join public.system_menu_settings m on m.menu_key='style-assist'
 left join public.system_role_access a on a.role=p.role and a.menu_key='style-assist'
 where p.id=$1 and p.shop_id=$2 and p.role=$3 and p.is_active=true and sm.status='active' and sm.role=p.role and s.suspended_at is null`,[ctx.userId,ctx.shopId,ctx.role]);
 const r=rows[0];return !!r&&r.menu_enabled===true&&
 (ctx.role==="madam"||(["staff","trainer"].includes(ctx.role)&&r.can_view===true&&r.can_edit===true))&&
 getPlanEntitlements(r.plan,r.trial_ends_at?new Date(r.trial_ends_at).toISOString():null,new Date(),r.academy_paid_until?new Date(r.academy_paid_until).toISOString():null).canWrite("style-assist");
}
async function clock(db:Queryable){const {rows}=await db.query("select (clock_timestamp() at time zone 'UTC')::date::text as day");return rows[0].day as string;}
export async function speechAvailability(ctx:TenantContext,config:Config){
 if(!cloudSpeechReady(config)||!await authorized(getPool(),ctx))return {enabled:false,available:false};
 const db=getPool(),day=await clock(db),budget=await sharedFreeBudget(db,day);
 const r=await db.query("select used from private.style_speech_shop_daily where shop_id=$1 and day=$2",[ctx.shopId,day]);
 return {enabled:true,available:budget.canReserve("speech")&&budget.speech<SPEECH_PLATFORM_LIMIT&&(r.rows[0]?.used??0)<SPEECH_STUDIO_LIMIT};
}
export async function reserveCloudSpeech(ctx:TenantContext,config:Config){
 if(!cloudSpeechReady(config))throw new StyleProviderError(503,"Cloud microphone is unavailable.");
 const db=await getPool().connect();
 try{
  await db.query("begin");await db.query("select pg_advisory_xact_lock(87312036)");
  if(!await authorized(db,ctx))throw new StyleProviderError(403,"Cloud microphone is not available for this role or plan.");
  const day=await clock(db),budget=await sharedFreeBudget(db,day);
  if(!budget.canReserve("speech")||budget.speech>=SPEECH_PLATFORM_LIMIT)throw new StyleProviderError(429,"Today's shared free AI capacity is used. Type instead; try voice tomorrow.");
  const active=await db.query("select 1 from private.style_speech_shop_daily where shop_id=$1 and (lease_until>clock_timestamp() or last_started_at>clock_timestamp()-interval '15 seconds') limit 1",[ctx.shopId]);
  if(active.rowCount)throw new StyleProviderError(429,"Your studio has a recent voice request. Wait a moment or type instead.");
  const r=await db.query("select used from private.style_speech_shop_daily where shop_id=$1 and day=$2",[ctx.shopId,day]);
  if((r.rows[0]?.used??0)>=SPEECH_STUDIO_LIMIT)throw new StyleProviderError(429,"Today's studio voice allowance is used. Type instead.");
  const lease=randomUUID();
  await db.query(`insert into private.style_speech_shop_daily as t(shop_id,day,used,last_started_at,lease_id,lease_until)
 values($1,$2,1,clock_timestamp(),$3,clock_timestamp()+interval '90 seconds')
 on conflict(shop_id,day) do update set used=t.used+1,last_started_at=excluded.last_started_at,lease_id=excluded.lease_id,lease_until=excluded.lease_until`,[ctx.shopId,day,lease]);
  await db.query("insert into private.style_speech_platform_daily as t(day,used) values($1,1) on conflict(day) do update set used=t.used+1",[day]);
  await db.query("commit");return {day,lease};
 }catch(e){await db.query("rollback").catch(()=>{});throw e;}finally{db.release();}
}
export async function releaseCloudSpeech(ctx:TenantContext,reservation:{day:string;lease:string}){
 // No refunds. Lease is cleared only by its owner, or naturally expires.
 await getPool().query("update private.style_speech_shop_daily set lease_id=null,lease_until=null where shop_id=$1 and day=$2 and lease_id=$3",[ctx.shopId,reservation.day,reservation.lease]);
}
export async function transcribeCloudSpeech(config:Config,wav:Uint8Array,signal:AbortSignal){
 if(!cloudSpeechReady(config)||!validateCanonicalWav(wav))throw new StyleProviderError(503,"Cloud microphone is unavailable.");
 if(signal.aborted)throw new StyleProviderError(499,"Voice request cancelled.");
 let res:Response;try{
  res=await fetch("https://api.cloudflare.com/client/v4/accounts/"+config.cfg.style_cloudflare_account+"/ai/run/"+CLOUD_SPEECH_MODEL,{
   method:"POST",redirect:"error",headers:{"content-type":"application/json",authorization:"Bearer "+config.cfg.style_cloudflare_token},
   body:JSON.stringify({audio:Buffer.from(wav).toString("base64"),task:"transcribe",language:"en",vad_filter:true,condition_on_previous_text:false,beam_size:1}),
   signal:AbortSignal.any([signal,AbortSignal.timeout(25_000)])
  });
 }catch{throw new StyleProviderError(502,"Voice transcription could not respond. No automatic retry was made.");}
 if(!res.ok)throw new StyleProviderError(502,"Voice transcription is unavailable. No automatic retry was made.");
 // Bounded response. Never expose raw provider error, VTT, segments, or request data.
 const reader=res.body?.getReader();if(!reader)throw new StyleProviderError(502,"No usable transcript.");
 let data="";try{const decoder=new TextDecoder();let size=0;while(true){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>100_000){await reader.cancel();throw Error();}data+=decoder.decode(value,{stream:true});}data+=decoder.decode();const envelope=JSON.parse(data);const text=envelope?.result?.text;if(envelope?.success!==true||typeof text!=="string"||!text.trim()||text.length>1000)throw Error();return text.trim().slice(0,400);}
 catch{throw new StyleProviderError(502,"No usable transcript. Type or try again manually.");}finally{reader.releaseLock();}
}
