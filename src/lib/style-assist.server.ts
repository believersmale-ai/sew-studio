import { getPool } from "@/lib/db/pool";
import type { TenantContext } from "@/lib/db/session";
import { loadRoleOverrides } from "@/lib/role-access.server";
import { getPlanEntitlements } from "@/lib/plans";
import { configuredCount } from "@/lib/style-assist-policy";
import { StyleProviderError, styleConfiguration } from "@/lib/style-assist-provider";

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
  return plan==="trial" ? configuredCount(kind==="image"?c.cfg.style_trial_image_limit:c.cfg.style_trial_text_limit,kind==="image"?4:12)
    : configuredCount(kind==="image"?c.cfg.style_paid_image_limit:c.cfg.style_paid_text_limit,kind==="image"?100:200);
}
function globalAllowance(c: Config, kind: Kind) {
  return configuredCount(kind==="image"?c.cfg.style_platform_image_limit:c.cfg.style_platform_text_limit,kind==="image"?1000:5000);
}
const month = "date_trunc('month', now() at time zone 'UTC')::date";
const shopTrial = "private.style_assist_trial_usage";
const shopPaid = "private.style_assist_paid_usage";
const platform = "private.style_assist_platform_usage";
const dailyTable="private.style_assist_platform_daily_usage";
const today="(now() at time zone 'UTC')::date";
const dailyLimit=30; // each kind per UTC day, well below free-account allowance with fixed models/sizes.


export async function styleUsage(ctx: TenantContext, plan: string, config: Config) {
  const table = plan==="trial" ? shopTrial : shopPaid;
  const result = await getPool().query(
    `select kind,used from ${table} where shop_id=$1 ${plan==="trial"?"":`and month=${month}`}`,[ctx.shopId]);
  const total = await getPool().query(`select kind,used from ${platform} where month=${month}`);
  const daily = await getPool().query(`select kind,used from ${dailyTable} where day=${today}`);
  function remaining(kind:Kind) {
    return Math.max(0,Math.min(allowance(config,plan,kind)-(result.rows.find(r=>r.kind===kind)?.used??0),
      globalAllowance(config,kind)-(total.rows.find(r=>r.kind===kind)?.used??0),dailyLimit-(daily.rows.find(r=>r.kind===kind)?.used??0)));
  }
  return {plan,textProvider:config.provider,imageProvider:config.imageProvider,period:plan==="trial"?"entire trial":"calendar month",
    textReady:config.textReady,imageReady:config.imageReady,
    textRemaining:config.textReady?remaining("text"):0,imageRemaining:config.imageReady?remaining("image"):0};
}

// Every request reserves a chargeable attempt before the network call. Do not
// refund on transport failure: upstream may have accepted a billable request.
export async function reserveStyleAttempt(ctx: TenantContext, plan: string, config: Config, kind: Kind) {
  if (!(kind==="image"?config.imageReady:config.textReady)) throw new StyleProviderError(503,"AI is not configured.");
  const max = allowance(config,plan,kind), globalMax=globalAllowance(config,kind);
  if (!max || !globalMax) throw new StyleProviderError(429,"This AI allowance is not available. Use the free style guide.");
  const db = await getPool().connect();
  try {
    await db.query("begin");
    // One global transaction lock; short critical section, no network I/O.
    await db.query("select pg_advisory_xact_lock(87312036)");
    const monthResult = await db.query(`select ${month}::text as month,${today}::text as day`);
    const currentMonth = monthResult.rows[0].month;
    const currentDay=monthResult.rows[0].day;
    const daily=await db.query(`select used from ${dailyTable} where day=$1 and kind=$2`,[currentDay,kind]);
    const global = await db.query(`select used from ${platform} where month=$1 and kind=$2`,[currentMonth,kind]);
    const trial = plan==="trial";
    const table = trial?shopTrial:shopPaid;
    const row = await db.query(`select used from ${table} where shop_id=$1 and kind=$2 ${trial?"":"and month=$3"}`,trial?[ctx.shopId,kind]:[ctx.shopId,kind,currentMonth]);
    if ((row.rows[0]?.used??0)>=max || (global.rows[0]?.used??0)>=globalMax || (daily.rows[0]?.used??0)>=dailyLimit) throw new StyleProviderError(429,"AI allowance used. Use the free style guide.");
    await db.query(`insert into ${dailyTable} as d(day,kind,used) values($1,$2,1) on conflict(day,kind) do update set used=d.used+1`,[currentDay,kind]);
    await db.query(`insert into ${platform} as p(month,kind,used) values($1,$2,1) on conflict(month,kind) do update set used=p.used+1`,[currentMonth,kind]);
    if (trial) await db.query(`insert into ${shopTrial} as t(shop_id,kind,used) values($1,$2,1) on conflict(shop_id,kind) do update set used=t.used+1`,[ctx.shopId,kind]);
    else await db.query(`insert into ${shopPaid} as p(shop_id,kind,month,used) values($1,$2,$3,1) on conflict(shop_id,month,kind) do update set used=p.used+1`,[ctx.shopId,kind,currentMonth]);
    await db.query("commit");
  } catch (e) { await db.query("rollback").catch(()=>{}); throw e; }
  finally { db.release(); }
}

export function styleError(e: unknown): Response {
  if(e instanceof StyleProviderError) return Response.json({error:e.message},{status:e.status});
  // No raw provider payloads, customer context, API keys or stack traces.
  console.warn("[style-assist] Request could not complete.");
  return Response.json({error:"Style Assist is temporarily unavailable."},{status:503});
}
