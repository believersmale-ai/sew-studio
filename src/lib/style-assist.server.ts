import { getPool } from "@/lib/db/pool";
import type { TenantContext } from "@/lib/db/session";
import { loadRoleOverrides } from "@/lib/role-access.server";
import { getPlanEntitlements } from "@/lib/plans";
import type { Pool } from "pg";
import { trialSketchWindow } from "@/lib/studio-trial";
import { configuredCount, TRIAL_IMAGE_MONTHLY_MAX } from "@/lib/style-assist-policy";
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
  return {used:rows[0].current+carry,carry};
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
  return {plan,textProvider:config.provider,imageProvider:config.imageProvider,period:trial?"entire trial":"calendar month",
    imagePeriod:trial?(imageWindow===null?"trial sketch period ended":`trial month ${imageWindow} of 3`):"calendar month",
    trialImageWindow:imageWindow,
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

export function styleError(e: unknown): Response {
  if(e instanceof StyleProviderError) return Response.json({error:e.message},{status:e.status});
  // No raw provider payloads, customer context, API keys or stack traces.
  console.warn("[style-assist] Request could not complete.");
  return Response.json({error:"Style Assist is temporarily unavailable."},{status:503});
}
