import { studioReferences, profileReferences } from "@/lib/reference-ids.server";
import { NextResponse } from "next/server";
import { adminHasArea } from "@/lib/admin-access";
import { privateResponseHeaders } from "@/lib/private-response";
import { getSystemAdminSession } from "@/lib/db/session";
import { createAdminClient } from "@/lib/db/adminClient";
import { getPool } from "@/lib/db/pool";
import { trialEndDate } from "@/lib/plans";

type Ctx = { params: Promise<{ id: string }> };
type PlanRequestRow = {
  id: string;
  requested_plan: "starter" | "pro" | "enterprise";
  status: "pending" | "approved" | "declined";
  message: string;
  created_at: string;
  updated_at: string;
};

// GET /api/admin/shops/:id — full detail: the shop, its members, and
// recent orders. Full platform-management access — this deliberately
// bypasses RLS, unlike every shop-scoped route elsewhere in the app.
export async function GET(_req: Request, { params }: Ctx) {
  const ctx = await getSystemAdminSession();
  if (!ctx) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!adminHasArea(ctx,"studios")) return NextResponse.json({error:"Forbidden"},{status:403,headers:privateResponseHeaders});
  const { id } = await params;
  const admin = createAdminClient();

  const { data: shop } = await admin.from("shops").select("*").eq("id", id).maybeSingle();
  if (!shop) {
    return NextResponse.json({ error: "Shop not found" }, { status: 404 });
  }

  const [{ data: members }, { data: orders }, { count: customerCount }, { data: latestRequest }] = await Promise.all([
    admin
      .from("profiles")
      .select(ctx.isSuper?"id, full_name, email, role, phone, created_at":"id, full_name, email, role, created_at")
      .eq("shop_id", id)
      .order("created_at", { ascending: true }),
    admin
      .from("orders")
      .select(ctx.isSuper?"id, garment_design, status, selling_price, order_date, created_at, customer:customers(name)":"id, status, order_date, created_at")
      .eq("shop_id", id)
      .order("created_at", { ascending: false })
      .limit(20),
    admin.from("customers").select("id", { count: "exact", head: true }).eq("shop_id", id),
    admin
      .from("shop_plan_requests")
      .select("id, requested_plan, status, message, created_at, updated_at")
      .eq("shop_id", id)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle(),
  ]);

  const [references, memberReferences] = await Promise.all([
    studioReferences([shop.id]),
    profileReferences(shop.id, (members || []).map(m => m.id), true),
  ]);
  const trialHistory = ctx.isSuper ? (await getPool().query("select id::text, admin_email as \"adminEmail\", previous_expiry as \"previousExpiry\", new_expiry as \"newExpiry\", days, reason, created_at as \"createdAt\" from private.trial_extension_history where shop_id = $1 order by created_at desc, id desc limit 100", [id])).rows : [];
  return NextResponse.json({
    trialHistory,
    memberLimitOverride: shop.member_limit_override ?? null,
    academyPaidUntil: shop.academy_paid_until ?? null,
    academyEnabled: shop.academy_enabled ?? null,
    id: shop.id,
    referenceId: references.get(shop.id) ?? null,
    name: shop.name,
    slug: shop.slug,
    plan: shop.plan,
    trialStartedAt: shop.trial_started_at,
    trialEndsAt: shop.trial_ends_at,
    currency: shop.currency,
    suspendedAt: shop.suspended_at,
    suspendedReason: shop.suspended_reason,
    createdAt: shop.created_at,
    customerCount: customerCount ?? 0,
    latestPlanRequest: latestRequest
      ? {
          id: latestRequest.id,
          requestedPlan: latestRequest.requested_plan,
          status: latestRequest.status,
          message: latestRequest.message,
          createdAt: latestRequest.created_at,
          updatedAt: latestRequest.updated_at,
        }
      : null,
    members: (members || []).map((m) => ({
      id: m.id,
      referenceId: memberReferences.get(m.id) ?? null,
      fullName: m.full_name,
      email: m.email,
      role: m.role,
      phone: ctx.isSuper?m.phone:null,
      createdAt: m.created_at,
    })),
    recentOrders: (orders || []).map((o) => ({
      id: o.id,
      garmentDesign: ctx.isSuper?o.garment_design:null,
      status: o.status,
      sellingPrice: ctx.isSuper?o.selling_price:null,
      orderDate: o.order_date,
      createdAt: o.created_at,
      customerName: ctx.isSuper?((o.customer as { name?: string } | null)?.name ?? null):null,
    })),
  }, { headers: privateResponseHeaders });
}

// PATCH /api/admin/shops/:id — edit shop fields and/or suspend/unsuspend.
export async function PATCH(req: Request, { params }: Ctx) {
  const ctx = await getSystemAdminSession();
  if (!ctx) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!adminHasArea(ctx,"studios")) return NextResponse.json({error:"Forbidden"},{status:403,headers:privateResponseHeaders});
  const { id } = await params;
  const body = await req.json().catch(() => ({}));
  if (body && typeof body === "object" && "academyPaidUntil" in body) {
    if (!ctx.isSuper) return NextResponse.json({error:"Forbidden"},{status:403});
    const expiry=body.academyPaidUntil;
    if(typeof expiry!=="string"||!Number.isFinite(Date.parse(expiry))||Date.parse(expiry)<=Date.now())return NextResponse.json({error:"Choose a future coverage end."},{status:400});
    const {rows}=await getPool().query("update public.shops set academy_paid_until=$2,academy_enabled=true where id=$1 and plan='pro' and (academy_paid_until is null or academy_paid_until<$2::timestamptz) returning id",[id,expiry]);
    return rows.length?NextResponse.json({ok:true}):NextResponse.json({error:"Only Pro studios with a later coverage date are eligible."},{status:409});
  }
  if (body && typeof body === "object" && "academyEnabled" in body) {
    if (!ctx.isSuper) return NextResponse.json({error:"Forbidden"},{status:403});
    if (body.academyEnabled!==null && typeof body.academyEnabled!=="boolean") return NextResponse.json({error:"Invalid academy preference"},{status:400});
    const {rows}=await getPool().query("update public.shops set academy_enabled=$2 where id=$1 returning id",[id,body.academyEnabled]);
    return rows.length?NextResponse.json({ok:true}):NextResponse.json({error:"Studio not found"},{status:404});
  }
  if (body && typeof body === "object" && "reviewUpgrade" in body) {
    if (!ctx.isSuper) return NextResponse.json({error:"Main administrator access required."},{status:403});
    if (!["approve","decline"].includes(body.reviewUpgrade) || typeof body.requestId !== "string") return NextResponse.json({error:"Invalid review."},{status:400});
    const client = await getPool().connect();
    try {
      await client.query("begin");
      const shop = await client.query("select plan from public.shops where id=$1 for update",[id]);
      const request = await client.query("select id, requested_plan from public.shop_plan_requests where id::text=$1 and shop_id=$2 and status='pending' for update",[body.requestId,id]);
      const target = request.rows[0]?.requested_plan;
      const pausedProposalDecline = target==="starter" && body.reviewUpgrade==="decline";
      if (!shop.rows.length || (!["pro","enterprise"].includes(target) && !pausedProposalDecline) || (body.reviewUpgrade==="approve" && (shop.rows[0].plan==="enterprise" || shop.rows[0].plan===target))) {
        await client.query("rollback");
        return NextResponse.json({error:"Request is no longer eligible. Refresh studio details."},{status:409});
      }
      if(body.reviewUpgrade==="approve") await client.query("update public.shops set plan=$2 where id=$1",[id,target]);
      await client.query("update public.shop_plan_requests set status=$2, reviewed_by=$3, reviewed_at=now(), updated_at=now() where id=$1",[request.rows[0].id,body.reviewUpgrade==="approve"?"approved":"declined",ctx.adminId]);
      await client.query("insert into public.system_platform_audit_log(admin_id,action,entity,entity_id,details) values($1,'studio.plan_review','studio',$2,$3::jsonb)",[ctx.adminId,id,JSON.stringify({outcome:body.reviewUpgrade,plan:target})]);
      await client.query("commit");
      return NextResponse.json({ok:true});
    } catch(error) {
      await client.query("rollback").catch(()=>{});
      console.error("[admin/upgrade-review]",error);
      return NextResponse.json({error:"Could not review request."},{status:500});
    } finally {client.release();}
  }
  if (body && typeof body === "object" && "extendTrialDays" in body) {
    if (!ctx.isSuper) return NextResponse.json({ error: "Only the system administrator can extend trials." }, { status: 403 });
    const days = body.extendTrialDays;
    const reason = typeof body.reason === "string" ? body.reason.trim() : "";
    if (!Number.isInteger(days) || days < 1 || days > 365 || !reason || reason.length > 500) return NextResponse.json({ error: "Choose 1–365 days and provide a reason of up to 500 characters." }, { status: 400 });
    const client = await getPool().connect();
    try {
      await client.query("begin");
      const current = await client.query("select trial_ends_at from public.shops where id = $1 and plan = 'trial' for update", [id]);
      if (!current.rows.length) {
        await client.query("rollback");
        return NextResponse.json({ error: "Only existing trial studios can be extended." }, { status: 409 });
      }
      const { rows } = await client.query("update public.shops set trial_ends_at = greatest(coalesce(trial_ends_at, now()), now()) + ($2::integer * interval '1 day') where id = $1 returning trial_ends_at", [id, days]);
      const audit = await client.query('insert into private.trial_extension_history (shop_id, admin_id, admin_email, previous_expiry, new_expiry, days, reason) values ($1,$2,$3,$4,$5,$6,$7) returning id::text, admin_email as "adminEmail", previous_expiry as "previousExpiry", new_expiry as "newExpiry", days, reason, created_at as "createdAt"', [id, ctx.adminId, ctx.email, current.rows[0].trial_ends_at, rows[0].trial_ends_at, days, reason]);
      await client.query("commit");
      return NextResponse.json({ trialEndsAt: rows[0].trial_ends_at, trialExtension: audit.rows[0] });
    } catch (error) {
      await client.query("rollback").catch(() => {});
      console.error("[admin/trial-extension]", error);
      return NextResponse.json({ error: "Could not extend trial." }, { status: 500 });
    } finally { client.release(); }
  }
  const admin = createAdminClient();

  const { data: existing } = await admin.from("shops").select("id, plan").eq("id", id).maybeSingle();
  if (!existing) {
    return NextResponse.json({ error: "Shop not found" }, { status: 404 });
  }

  const data: Record<string, unknown> = {};
  if (typeof body.name === "string" && body.name.trim()) data.name = body.name.trim();
  if ("plan" in body) {
    if (body.plan !== "trial" && body.plan !== "pro" && body.plan !== "enterprise") {
      return NextResponse.json({ error: "Plan must be Trial, Pro, or Enterprise." }, { status: 400 });
    }
    if(body.plan!==existing.plan && !ctx.isSuper) return NextResponse.json({error:"Only the main administrator can change a studio plan."},{status:403,headers:privateResponseHeaders});
    // The existing service-client edit path does not support a shared
    // transaction. Log intent before a direct plan change, never payment
    // details or customer data; the audit is not proof of completion.
    if(body.plan!==existing.plan){
      try {
        await getPool().query("insert into public.system_platform_audit_log(admin_id,action,entity,entity_id,details) values($1,'studio.plan_change_requested','studio',$2,$3::jsonb)",[ctx.adminId,id,JSON.stringify({previousPlan:existing.plan,requestedPlan:body.plan})]);
      }catch{
        console.warn("[admin/shops] Plan change audit unavailable.");
        return NextResponse.json({error:"Could not authorize audited plan change."},{status:503,headers:privateResponseHeaders});
      }
    }
    data.plan = body.plan;
    if (body.plan === "trial" && existing.plan !== "trial") {
      const trialStart = new Date();
      data.trial_started_at = trialStart.toISOString();
      data.trial_ends_at = trialEndDate(trialStart).toISOString();
    }
  }
  if (typeof body.currency === "string" && body.currency.trim()) data.currency = body.currency.trim().toUpperCase();

  if (typeof body.suspended === "boolean") {
    if (body.suspended) {
      data.suspended_at = new Date().toISOString();
      data.suspended_reason =
        typeof body.suspendedReason === "string" && body.suspendedReason.trim()
          ? body.suspendedReason.trim()
          : null;
    } else {
      data.suspended_at = null;
      data.suspended_reason = null;
    }
  }

  if (Object.keys(data).length === 0) {
    return NextResponse.json({ error: "Nothing to update." }, { status: 400 });
  }

  const { data: updated, error } = await admin
    .from("shops")
    .update(data)
    .eq("id", id)
    .select("*")
    .single();
  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  let latestPlanRequest: PlanRequestRow | null = null;
  const { data: pendingRequest, error: requestError } = await admin
    .from("shop_plan_requests")
    .select("id, requested_plan, status, message, created_at, updated_at")
    .eq("shop_id", id)
    .eq("status", "pending")
    .maybeSingle();
  if (requestError) {
    console.error("[admin/shops] could not load upgrade request after plan update", requestError);
    return NextResponse.json({ error: "Plan was updated, but its upgrade request could not be refreshed." }, { status: 500 });
  }
  if (pendingRequest && typeof data.plan === "string" && existing.plan !== data.plan) {
    const status = pendingRequest.requested_plan === data.plan ? "approved" : "declined";
    const { error: reviewError } = await admin
      .from("shop_plan_requests")
      .update({
        status,
        reviewed_by: ctx.adminId,
        reviewed_at: new Date().toISOString(),
      })
      .eq("id", pendingRequest.id);
    if (reviewError) {
      console.error("[admin/shops] could not review plan request", reviewError);
      return NextResponse.json({ error: "Plan was updated, but the upgrade request could not be reviewed." }, { status: 500 });
    }
    latestPlanRequest = { ...pendingRequest, status };
  } else {
    const { data: latest } = await admin
      .from("shop_plan_requests")
      .select("id, requested_plan, status, message, created_at, updated_at")
      .eq("shop_id", id)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    latestPlanRequest = latest;
  }

  return NextResponse.json({
    id: updated.id,
    name: updated.name,
    slug: updated.slug,
    plan: updated.plan,
    trialStartedAt: updated.trial_started_at,
    trialEndsAt: updated.trial_ends_at,
    latestPlanRequest: latestPlanRequest
      ? {
          id: latestPlanRequest.id,
          requestedPlan: latestPlanRequest.requested_plan,
          status: latestPlanRequest.status,
          message: latestPlanRequest.message,
          createdAt: latestPlanRequest.created_at,
          updatedAt: latestPlanRequest.updated_at,
        }
      : null,
    currency: updated.currency,
    suspendedAt: updated.suspended_at,
    suspendedReason: updated.suspended_reason,
    createdAt: updated.created_at,
  });
}
