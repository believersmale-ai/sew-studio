import { getPool } from "@/lib/db/pool";
import type { TenantContext } from "@/lib/db/session";
import { loadRoleOverrides } from "@/lib/role-access.server";
import { getPlanEntitlements } from "@/lib/plans";
import type { Pool } from "pg";
import { trialSketchWindow } from "@/lib/studio-trial";
import { configuredCount, TRIAL_IMAGE_MONTHLY_MAX, imageSchema, type Brief, type ImageBrief, type StyleResult } from "@/lib/style-assist-policy";
import { createHash } from "node:crypto";
import { accountConsentState } from "@/lib/account-consent.server";
import { StyleProviderError, styleConfiguration } from "@/lib/style-assist-provider";
import {cloudSpeechApproved} from "@/lib/cloud-speech-policy";
import {sharedBudgetIfActive} from "@/lib/cloud-speech-budget.server";

type Kind = "text" | "image";
type Config = Awaited<ReturnType<typeof styleConfiguration>>;

export async function stylePlan(ctx: TenantContext) {
  // The Studio sidebar defaults to owner-only. A staff or trainer role may
  // generate only if explicitly granted edit access by a platform administrator.
  if (ctx.role === "trainee" || (ctx.role!=="madam" && !(await loadRoleOverrides()).get(ctx.role+":style-assist")?.edit)) {
    throw new StyleProviderError(403,"Your role cannot generate Style Assist concepts.");
  }
  const {rows} = await getPool().query(
    "select plan,trial_ends_at,suspended_at from public.shops where id=$1", [ctx.shopId]);
  const shop = rows[0];
  if (!shop || shop.suspended_at || !getPlanEntitlements(shop.plan,shop.trial_ends_at?.toISOString?.() ?? shop.trial_ends_at).canWrite("style-assist")) {
    throw new StyleProviderError(403,"Your studio's plan is view-only.");
  }
  return getPlanEntitlements(shop.plan,shop.trial_ends_at?.toISOString?.() ?? shop.trial_ends_at).plan;
}
function allowance(c: Config, plan: string, kind: Kind) {
  return plan==="trial" ? configuredCount(kind==="image"?c.cfg.style_trial_image_limit:c.cfg.style_trial_text_limit,kind==="image"?TRIAL_IMAGE_MONTHLY_MAX:12)
    : configuredCount(kind==="image"?c.cfg.style_paid_image_limit:c.cfg.style_paid_text_limit,kind==="image"?100:200);
}
function globalAllowance(c: Config, kind: Kind) {
  return configuredCount(kind==="image"?c.cfg.style_platform_image_limit:c.cfg.style_platform_text_limit,kind==="image"?1000:5000);
}
const shopTrial = "private.style_assist_trial_usage";
const shopPaid = "private.style_assist_paid_usage";
const platform = "private.style_assist_platform_usage";
const dailyTable="private.style_assist_platform_daily_usage";
const trialImageTable="private.style_assist_trial_image_usage";
const batchTable="private.style_assist_visual_batches";
const resetEpoch="private.style_assist_trial_batch_reset_epoch";
const resetBaseline="private.style_assist_trial_batch_reset_baseline";
const dailyLimit=30; // each kind per UTC day, well below free-account allowance with fixed models/sizes.



type Queryable=Pick<Pool,"query">;
async function registrationWindow(db:Queryable,shopId:string,now:Date,lock=false){
  const {rows}=await db.query(
    `select created_at,trial_ends_at,plan,suspended_at from public.shops where id=$1 ${lock?"for share":""}`,[shopId]);
  const shop=rows[0];
  const expiry=shop?.trial_ends_at?new Date(shop.trial_ends_at).getTime():NaN;
  if(!shop || shop.plan!=="trial" || shop.suspended_at || !Number.isFinite(expiry) || expiry<=now.getTime()) return null;
  return trialSketchWindow(new Date(shop.created_at),now);
}
async function imageWindowUsage(db:Queryable,shopId:string,window:number){
  const {rows}=await db.query(
    `select coalesce(sum(used),0)::int as total,coalesce(sum(used) filter(where window_no=$2),0)::int as current
     from ${trialImageTable} where shop_id=$1`,[shopId,window]);
  const legacy=await db.query(`select used from ${shopTrial} where shop_id=$1 and kind='image'`,[shopId]);
  // An older application container may finish a lifetime reservation after
  // migration. Keep that attempt, including when it exhausts this window.
  const carry=Math.max(0,(legacy.rows[0]?.used??0)-rows[0].total);
  // One controlled rollout baseline discounts only pre-rollout usage in
  // the studio's then-active trial window; raw cumulative history stays intact.
  const baseline=await db.query(`select used_before from ${resetBaseline} where shop_id=$1 and window_no=$2`,[shopId,window]);
  return {used:Math.max(0,rows[0].current+carry-(baseline.rows[0]?.used_before??0)),carry};
}
async function addImageWindowUsage(db:Queryable,shopId:string,window:number,amount:number){
  await db.query(`insert into ${trialImageTable} as t(shop_id,window_no,used) values($1,$2,$3)
    on conflict(shop_id,window_no) do update set used=t.used+excluded.used`,[shopId,window,amount]);
}
async function meterClock(db:Queryable){
  // After the advisory lock, read the same UTC instant for day, month and
  // registration window. Transaction start time can be stale at a boundary.
  const {rows}=await db.query(`with stamp as (select clock_timestamp() as instant)
    select instant,date_trunc('month',instant at time zone 'UTC')::date::text as month,
    (instant at time zone 'UTC')::date::text as day from stamp`);
  return {instant:new Date(rows[0].instant),month:rows[0].month as string,day:rows[0].day as string};
}

async function sharedActualCapacity(db:Queryable,clock:Awaited<ReturnType<typeof meterClock>>,config:Config,kind:Kind){
  const monthly=await db.query(`select used from ${platform} where month=$1 and kind=$2`,[clock.month,kind]);
  const daily=await db.query(`select used from ${dailyTable} where day=$1 and kind=$2`,[clock.day,kind]);
  const shared=await sharedBudgetIfActive(db,clock.day,cloudSpeechApproved(config,process.env));
  return Math.max(0,Math.min(globalAllowance(config,kind)-(monthly.rows[0]?.used??0),dailyLimit-(daily.rows[0]?.used??0),shared?.attemptsLeft(kind)??Infinity));
}
async function addActualAttempt(db:Queryable,clock:Awaited<ReturnType<typeof meterClock>>,kind:Kind){
  await db.query(`insert into ${dailyTable} as d(day,kind,used) values($1,$2,1) on conflict(day,kind) do update set used=d.used+1`,[clock.day,kind]);
  await db.query(`insert into ${platform} as p(month,kind,used) values($1,$2,1) on conflict(month,kind) do update set used=p.used+1`,[clock.month,kind]);
}
function hashConcept(c:ImageBrief){return createHash("sha256").update(JSON.stringify(c)).digest("hex");}
function permittedImage(concept:StyleResult["concepts"][number],brief:Brief){
  const parsed=imageSchema.safeParse({consent:true,concept:{
    conceptName:concept.conceptName,silhouette:concept.silhouette,fabric:concept.fabric,colour:concept.colour,
    neckline:concept.neckline,sleeveStyle:concept.sleeveStyle,length:concept.length,embellishment:concept.embellishment,
    garmentType:brief.garmentType,garmentAudience:brief.garmentAudience
  }});
  return parsed.success?hashConcept(parsed.data.concept):"";
}
export async function styleUsage(ctx: TenantContext, plan: string, config: Config) {
  const db=getPool();
  const clock=await meterClock(db);
  const trial=plan==="trial";
  const table=trial?shopTrial:shopPaid;
  const result=await db.query(
    `select kind,used from ${table} where shop_id=$1 ${trial?"":"and month=$2"}`,
    trial?[ctx.shopId]:[ctx.shopId,clock.month]);
  const total=await db.query(`select kind,used from ${platform} where month=$1`,[clock.month]);
  const daily=await db.query(`select kind,used from ${dailyTable} where day=$1`,[clock.day]);
  const shared=await sharedBudgetIfActive(db,clock.day,cloudSpeechApproved(config,process.env));
  const imageWindow=trial?await registrationWindow(db,ctx.shopId,clock.instant):null;
  const windowUsed=imageWindow!==null?(await imageWindowUsage(db,ctx.shopId,imageWindow)).used:0;
  function remaining(kind:Kind) {
    if(trial && kind==="image" && imageWindow===null) return 0;
    const used=trial&&kind==="image"?windowUsed:(result.rows.find(r=>r.kind===kind)?.used??0);
    return Math.max(0,Math.min(allowance(config,plan,kind)-used,
      globalAllowance(config,kind)-(total.rows.find(r=>r.kind===kind)?.used??0),dailyLimit-(daily.rows.find(r=>r.kind===kind)?.used??0),shared?.attemptsLeft(kind)??Infinity));
  }
  const sharedRemaining=(kind:Kind)=>Math.max(0,Math.min(globalAllowance(config,kind)-(total.rows.find(r=>r.kind===kind)?.used??0),dailyLimit-(daily.rows.find(r=>r.kind===kind)?.used??0),shared?.attemptsLeft(kind)??Infinity));
  // One trial batch includes one written request without consuming the separate
  // lifetime standalone-text allowance. Shared text/image ceilings still apply.
  const visualBatchRemaining=trial&&imageWindow!==null&&config.imageReady&&config.imageProvider==="cloudflare"&&config.provider==="cloudflare"?Math.max(0,allowance(config,plan,"image")-windowUsed):0;
  const visualBatchImagesPerRequest=visualBatchRemaining&&config.textReady&&sharedRemaining("text")>0?Math.min(3,sharedRemaining("image")):0;
  return {plan,textProvider:config.provider,imageProvider:config.imageProvider,period:trial?"entire trial":"calendar month",
    imagePeriod:trial?(imageWindow===null?"trial sketch period ended":`trial month ${imageWindow} of 3`):"calendar month",
    trialImageWindow:imageWindow,
    visualBatchRemaining,visualBatchImagesPerRequest,
    textReady:config.textReady,imageReady:config.imageReady,
    ...(shared?{sharedDailyCapacityLimited:shared.attemptsLeft("text")<dailyLimit||shared.attemptsLeft("image")<dailyLimit}:{}),
    textRemaining:config.textReady?remaining("text"):0,imageRemaining:config.imageReady?remaining("image"):0};
}

// Every request reserves a chargeable attempt before the network call. Do not
// refund on transport failure: upstream may have accepted a billable request.
export async function reserveStyleAttempt(ctx: TenantContext, plan: string, config: Config, kind: Kind) {
  if (!(kind==="image"?config.imageReady:config.textReady)) throw new StyleProviderError(503,"AI is not configured.");
  const max = allowance(config,plan,kind), globalMax=globalAllowance(config,kind);
  if (!max || !globalMax) throw new StyleProviderError(429,"This AI allowance is not available. Use the free style guide.");
  const db = await getPool().connect();
  let committed=false;
  try {
    await db.query("begin");
    // One global transaction lock; short critical section, no network I/O.
    await db.query("select pg_advisory_xact_lock(87312036)");
    const clock=await meterClock(db);
    const currentMonth=clock.month,currentDay=clock.day;
    const shared=await sharedBudgetIfActive(db,currentDay,cloudSpeechApproved(config,process.env));
    if(shared&&!shared.canReserve(kind))throw new StyleProviderError(429,"Today’s shared free AI capacity is used. Your trial allowance was not spent; try tomorrow.");
    const daily=await db.query(`select used from ${dailyTable} where day=$1 and kind=$2`,[currentDay,kind]);
    const global = await db.query(`select used from ${platform} where month=$1 and kind=$2`,[currentMonth,kind]);
    const trial = plan==="trial";
    const table = trial?shopTrial:shopPaid;
    let imageWindow:number|null=null;
    let used:number;
    if(trial && kind==="image"){
      imageWindow=await registrationWindow(db,ctx.shopId,clock.instant,true);
      if(imageWindow===null) throw new StyleProviderError(429,"The three-month trial sketch period has ended. Use the free style guide.");
      const usage=await imageWindowUsage(db,ctx.shopId,imageWindow);
      used=usage.used;
      if(usage.carry>0) await addImageWindowUsage(db,ctx.shopId,imageWindow,usage.carry);
    } else {
      const row=await db.query(`select used from ${table} where shop_id=$1 and kind=$2 ${trial?"":"and month=$3"}`,trial?[ctx.shopId,kind]:[ctx.shopId,kind,currentMonth]);
      used=row.rows[0]?.used??0;
    }
    if(used>=max || (global.rows[0]?.used??0)>=globalMax || (daily.rows[0]?.used??0)>=dailyLimit){
      // Persist any migrated older-container debit, without incrementing the
      // shared or lifetime counters and without sending an AI request.
      await db.query("commit");committed=true;
      throw new StyleProviderError(429,"AI allowance used. Use the free style guide.");
    }
    await db.query(`insert into ${dailyTable} as d(day,kind,used) values($1,$2,1) on conflict(day,kind) do update set used=d.used+1`,[currentDay,kind]);
    await db.query(`insert into ${platform} as p(month,kind,used) values($1,$2,1) on conflict(month,kind) do update set used=p.used+1`,[currentMonth,kind]);
    if (trial) await db.query(`insert into ${shopTrial} as t(shop_id,kind,used) values($1,$2,1) on conflict(shop_id,kind) do update set used=t.used+1`,[ctx.shopId,kind]);
    else await db.query(`insert into ${shopPaid} as p(shop_id,kind,month,used) values($1,$2,$3,1) on conflict(shop_id,month,kind) do update set used=p.used+1`,[ctx.shopId,kind,currentMonth]);
    if(imageWindow!==null) await addImageWindowUsage(db,ctx.shopId,imageWindow,1);
    await db.query("commit");committed=true;
  } catch (e) { if(!committed) await db.query("rollback").catch(()=>{}); throw e; }
  finally { db.release(); }
}

type VisualBatchReservation={id:string;maxImages:number;consentRevision:string};
export async function assertVisualBatchConsent(ctx:TenantContext,expectedRevision?:string){
  const own=await accountConsentState(ctx);
  const revision=own.record?.revision;
  if(!own.adultEligible||!revision||(expectedRevision!==undefined&&revision!==expectedRevision))throw new StyleProviderError(403,"Your AI privacy choice changed. Review your own privacy settings before generating another visual batch.");
  return revision;
}
// The same global lock and clock as ordinary requests means concurrent
// batches and standalone sketches cannot overspend the studio or platform.
export async function reserveVisualBatch(ctx:TenantContext,plan:string,config:Config,request:{id:string;maxImages:number}):Promise<VisualBatchReservation>{
  if(plan!=="trial")throw new StyleProviderError(403,"Visual batches are available during the three-month studio trial.");
  if(!config.textReady||!config.imageReady||config.provider!=="cloudflare"||config.imageProvider!=="cloudflare")throw new StyleProviderError(503,"Free AI visual designs are not connected.");
  const max=allowance(config,plan,"image");
  if(!max)throw new StyleProviderError(429,"Visual batch allowance is unavailable.");
  const consentRevision=await assertVisualBatchConsent(ctx);
  const db=await getPool().connect();let committed=false;
  try{
    await db.query("begin");
    await db.query("select pg_advisory_xact_lock(87312036)");
    const clock=await meterClock(db);
    const window=await registrationWindow(db,ctx.shopId,clock.instant,true);
    if(window===null)throw new StyleProviderError(429,"The three-month trial visual batch period has ended.");
    const used=await imageWindowUsage(db,ctx.shopId,window);
    if(used.carry>0)await addImageWindowUsage(db,ctx.shopId,window,used.carry);
    if(used.used>=max){await db.query("commit");committed=true;throw new StyleProviderError(429,"Your monthly visual batch allowance is used.");}
    const images=Math.min(3,request.maxImages,await sharedActualCapacity(db,clock,config,"image"));
    if(images<1||await sharedActualCapacity(db,clock,config,"text")<1)throw new StyleProviderError(429,"Shared AI capacity is used. No visual batch was spent; try again later.");
    // A replay cannot dispatch the text model again, even after an uncertain
    // response or cancellation. No result content is retained here.
    const inserted=await db.query(`insert into ${batchTable}(id,shop_id,user_id,window_no,max_images,consent_revision,created_at,expires_at)
      values($1,$2,$3,$4,$5,$6,$7,$7::timestamptz + interval '6 minutes') on conflict(id) do nothing returning id`,
      [request.id,ctx.shopId,ctx.userId,window,images,consentRevision,clock.instant]);
    if(!inserted.rowCount)throw new StyleProviderError(409,"This visual batch was already requested. No duplicate AI request was sent.");
    // Retain all raw per-shop usage, including pre-rollout attempts; the
    // one-time audited baseline changes only available trial batch credits.
    await db.query(`insert into ${shopTrial} as t(shop_id,kind,used) values($1,'image',1) on conflict(shop_id,kind) do update set used=t.used+1`,[ctx.shopId]);
    await addImageWindowUsage(db,ctx.shopId,window,1);
    await addActualAttempt(db,clock,"text");
    await db.query("commit");committed=true;
    return {id:request.id,maxImages:images,consentRevision};
  }catch(e){if(!committed)await db.query("rollback").catch(()=>{});throw e;}finally{db.release();}
}

export async function completeVisualBatch(ctx:TenantContext,reservation:VisualBatchReservation,concepts:StyleResult["concepts"],brief:Brief){
  const hashes=concepts.slice(0,reservation.maxImages).map(c=>permittedImage(c,brief));
  const result=await getPool().query(`update ${batchTable} set ready=true,allowed_hashes=$4 where id=$1 and shop_id=$2 and user_id=$3 and NOT ready and expires_at>clock_timestamp() and not exists(select 1 from ${resetEpoch} e where e.id=1 and ${batchTable}.created_at<=e.applied_at) returning id`,[reservation.id,ctx.shopId,ctx.userId,hashes]);
  return {id:reservation.id,imageIndices:result.rowCount?hashes.flatMap((hash,i)=>hash?[i]:[]):[]};
}

export async function reserveVisualBatchImage(ctx:TenantContext,plan:string,config:Config,batch:{id:string;index:number},concept:ImageBrief){
  if(plan!=="trial"||!allowance(config,plan,"image")||!config.imageReady||config.provider!=="cloudflare"||config.imageProvider!=="cloudflare")throw new StyleProviderError(403,"This visual batch is not available.");
  const consentRevision=await assertVisualBatchConsent(ctx);
  const db=await getPool().connect();let committed=false;
  try{
    await db.query("begin");
    await db.query("select pg_advisory_xact_lock(87312036)");
    const clock=await meterClock(db);
    const window=await registrationWindow(db,ctx.shopId,clock.instant,true);
    const {rows}=await db.query(`select window_no,max_images,allowed_hashes,attempted_mask,ready,consent_revision from ${batchTable}
      where id=$1 and shop_id=$2 and user_id=$3 and expires_at>$4 and not exists(select 1 from ${resetEpoch} e where e.id=1 and ${batchTable}.created_at<=e.applied_at) for update`,[batch.id,ctx.shopId,ctx.userId,clock.instant]);
    const row=rows[0],bit=1<<batch.index;
    if(!row||!row.ready||row.consent_revision!==consentRevision||window===null||row.window_no!==window||batch.index>=row.max_images||row.allowed_hashes?.[batch.index]!==hashConcept(concept)){
      throw new StyleProviderError(403,"This visual batch or design is not available.");
    }
    if((row.attempted_mask&bit)!==0)throw new StyleProviderError(409,"This sketch was already requested. No duplicate AI request was sent.");
    if(await sharedActualCapacity(db,clock,config,"image")<1)throw new StyleProviderError(429,"Shared AI image capacity is used. No further sketches were requested.");
    await db.query(`update ${batchTable} set attempted_mask=attempted_mask | $2::int where id=$1`,[batch.id,bit]);
    await addActualAttempt(db,clock,"image");
    await db.query("commit");committed=true;
    return consentRevision;
  }catch(e){if(!committed)await db.query("rollback").catch(()=>{});throw e;}finally{db.release();}
}
export function styleError(e: unknown): Response {
  if(e instanceof StyleProviderError) return Response.json({error:e.message},{status:e.status});
  // No raw provider payloads, customer context, API keys or stack traces.
  console.warn("[style-assist] Request could not complete.");
  return Response.json({error:"Style Assist is temporarily unavailable."},{status:503});
}
