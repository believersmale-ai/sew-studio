import {randomUUID} from "node:crypto";
import {getPool} from "@/lib/db/pool";
import type {TenantContext} from "@/lib/db/session";
import {getPlanEntitlements} from "@/lib/plans";
import {invalidateSettingsCache} from "@/lib/integration-settings";
import {styleConfiguration,StyleProviderError} from "@/lib/style-assist-provider";
import {cloudSpeechApproved,MAX_STYLE_ENVELOPE_BYTES} from "@/lib/cloud-speech-policy";
import {sharedFreeBudget} from "@/lib/cloud-speech-budget.server";
import {configuredCount,providers} from "@/lib/style-assist-policy";
import {parseProfessionalReply,validateProfessionalQuestion,professionalInstruction,PROFESSIONAL_PLATFORM_DAY,PROFESSIONAL_STUDIO_DAY} from "@/lib/professional-assistant-policy";
import type {Pool} from "pg";

type Config=Awaited<ReturnType<typeof styleConfiguration>>;
export function professionalApproved(config:Config,env:Record<string,string|undefined>){
 return env.STUDIO_PROFESSIONAL_AI_ENABLED==="true"&&env.STUDIO_PROFESSIONAL_AI_APPROVED_ACCOUNT===config.cfg.style_cloudflare_account&&cloudSpeechApproved(config,env);
}
export async function professionalConfig(){
 if(process.env.STUDIO_PROFESSIONAL_AI_ENABLED!=="true")return null;
 invalidateSettingsCache();
 const config=await styleConfiguration();
 return professionalApproved(config,process.env)?config:null;
}
type Queryable=Pick<Pool,"query">;
async function authorized(db:Queryable,ctx:TenantContext){
 if(ctx.role!=="madam")return false; // initially owner-only pilot, local access unaffected
 const {rows}=await db.query(`select s.plan,s.trial_ends_at,s.academy_paid_until
 from public.profiles p join public.shops s on p.shop_id=s.id
 join public.studio_memberships sm on sm.user_id=p.id and sm.shop_id=s.id
 where p.id=$1 and p.shop_id=$2 and p.role='madam' and p.is_active=true and sm.status='active' and sm.role=p.role and s.suspended_at is null`,[ctx.userId,ctx.shopId]);
 const r=rows[0];
 return !!r&&getPlanEntitlements(r.plan,r.trial_ends_at?new Date(r.trial_ends_at).toISOString():null,new Date(),r.academy_paid_until?new Date(r.academy_paid_until).toISOString():null).canWrite("orders");
}
async function dayFor(db:Queryable){return (await db.query("select (clock_timestamp() at time zone 'UTC')::date::text as day")).rows[0].day as string;}
async function usage(db:Queryable,ctx:TenantContext,day:string){
 const {rows}=await db.query(`select
 coalesce((select used from private.style_assist_platform_daily_usage where day=$1 and kind='text'),0)::int as global_day,
 coalesce((select used from private.style_assist_platform_usage where month=date_trunc('month',$1::date)::date and kind='text'),0)::int as global_month,
 coalesce((select used from private.professional_assistant_platform_daily where day=$1),0)::int as platform,
 coalesce((select used from private.professional_assistant_shop_daily where shop_id=$2 and day=$1),0)::int as shop`,[day,ctx.shopId]);
 return rows[0] as {global_day:number;global_month:number;platform:number;shop:number};
}
async function capacity(db:Queryable,day:string,counts:Awaited<ReturnType<typeof usage>>,config:Config){
 return counts.global_day<30&&counts.global_month<configuredCount(config.cfg.style_platform_text_limit,5000)&&counts.platform<PROFESSIONAL_PLATFORM_DAY&&counts.shop<PROFESSIONAL_STUDIO_DAY&&(await sharedFreeBudget(db,day)).canReserve("text");
}
export async function professionalAvailability(ctx:TenantContext,config:Config){
 const db=getPool();if(!await authorized(db,ctx))return {enabled:false,available:false};
 const day=await dayFor(db),counts=await usage(db,ctx,day);return {enabled:true,available:await capacity(db,day,counts,config)};
}
export async function reserveProfessional(ctx:TenantContext,config:Config){
 const db=await getPool().connect();
 try{
  await db.query("begin");await db.query("select pg_advisory_xact_lock(87312036)");
  if(!await authorized(db,ctx))throw new StyleProviderError(403,"Professional AI is not available for your role or plan.");
  const day=await dayFor(db),counts=await usage(db,ctx,day);
  if(!await capacity(db,day,counts,config))throw new StyleProviderError(429,"The free daily assistant allowance is unavailable. Use the local assistant.");
  const recent=await db.query("select 1 from private.professional_assistant_shop_daily where shop_id=$1 and (lease_until>clock_timestamp() or last_started_at>clock_timestamp()-interval '10 seconds') limit 1",[ctx.shopId]);
  if(recent.rowCount)throw new StyleProviderError(429,"Another recent interpretation is active. Wait or use the local assistant.");
  const lease=randomUUID();
  await db.query("insert into private.style_assist_platform_daily_usage as d(day,kind,used) values($1,'text',1) on conflict(day,kind) do update set used=d.used+1",[day]);
  await db.query("insert into private.style_assist_platform_usage as p(month,kind,used) values(date_trunc('month',$1::date)::date,'text',1) on conflict(month,kind) do update set used=p.used+1",[day]);
  await db.query("insert into private.professional_assistant_platform_daily as d(day,used) values($1,1) on conflict(day) do update set used=d.used+1",[day]);
  await db.query(`insert into private.professional_assistant_shop_daily as d(shop_id,day,used,last_started_at,lease_id,lease_until)
 values($1,$2,1,clock_timestamp(),$3,clock_timestamp()+interval '60 seconds')
 on conflict(shop_id,day) do update set used=d.used+1,last_started_at=excluded.last_started_at,lease_id=excluded.lease_id,lease_until=excluded.lease_until`,[ctx.shopId,day,lease]);
  await db.query("commit");return {day,lease};
 }catch(e){await db.query("rollback").catch(()=>{});throw e;}finally{db.release();}
}
export async function finishProfessional(ctx:TenantContext,r:{day:string;lease:string}){
 await getPool().query("update private.professional_assistant_shop_daily set lease_id=null,lease_until=null where shop_id=$1 and day=$2 and lease_id=$3",[ctx.shopId,r.day,r.lease]);
}
export async function askProfessional(config:Config,raw:string,signal:AbortSignal){
 const text=validateProfessionalQuestion(raw);
 if(!text||signal.aborted)throw new StyleProviderError(400,"Use a generic non-private question.");
 const approved=await professionalConfig();
 if(!approved||approved.cfg.style_cloudflare_account!==config.cfg.style_cloudflare_account||approved.cfg.style_cloudflare_token!==config.cfg.style_cloudflare_token)throw new StyleProviderError(503,"Professional AI approval changed.");
 // Bounded single response; no streaming partial tool suggestions, no tools,
 // no previous dialogue, studio facts, memory, IDs or provider fallback.
 const payload={messages:[{role:"system",content:professionalInstruction},{role:"user",content:text}],max_completion_tokens:400,temperature:0.25,n:1,store:false,stream:false,chat_template_kwargs:{enable_thinking:false}};
 const body=JSON.stringify(payload);
 if(new TextEncoder().encode(body).length>MAX_STYLE_ENVELOPE_BYTES)throw new StyleProviderError(503,"Assistant configuration exceeds the bounded envelope.");
 let res:Response;try{
  res=await fetch("https://api.cloudflare.com/client/v4/accounts/"+approved.cfg.style_cloudflare_account+"/ai/run/"+providers.cloudflareText,{method:"POST",redirect:"error",headers:{"content-type":"application/json",authorization:"Bearer "+approved.cfg.style_cloudflare_token},body,signal:AbortSignal.any([signal,AbortSignal.timeout(20_000)])});
 }catch{throw new StyleProviderError(502,"The AI could not respond. No automatic retry was made.");}
 if(!res.ok)throw new StyleProviderError(502,"The AI is unavailable. No automatic retry was made.");
 const reader=res.body?.getReader();if(!reader)throw new StyleProviderError(502,"No valid answer.");
 try{let size=0,raw="",decoder=new TextDecoder();while(true){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>40000){await reader.cancel();throw Error();}raw+=decoder.decode(value,{stream:true});}raw+=decoder.decode();const data=JSON.parse(raw),choice=data?.result?.choices?.[0],reply=data?.result?.response??choice?.message?.content;
 if(data?.success!==true||typeof reply!=="string"||reply.length>1800||choice?.finish_reason==="length"||choice?.message?.tool_calls?.length||data?.result?.tool_calls?.length)throw Error();
 const result=parseProfessionalReply(JSON.parse(reply));if(!result)throw Error();return result;
 }catch{throw new StyleProviderError(502,"The AI returned no supported answer. Use the local assistant.");}finally{reader.releaseLock();}
}
