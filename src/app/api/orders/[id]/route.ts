import { cleanImageRef } from "@/lib/image-ref";
import { NextRequest, NextResponse } from "next/server";
import type { Database } from "@/lib/db/database.types";
import { getPool } from "@/lib/db/pool";
import { getTenant } from "@/lib/db/session";
import { studioDataAccess, scopedOrder, scopedTask, type StudioDataPolicy } from "@/lib/studio-data-access";
import { notifyCustomer, statusChangeMessage } from "@/lib/notify";
import {
  ALL_STAGES,
  applyStageState,
  currentStageOf,
  isProductionStage,
  logForStageMove,
  logOf,
  resolveMove,
} from "@/lib/production-stages";

const ORDER_SELECT =
  "*, customer:customers(*), assigned_staff:profiles!orders_assigned_staff_id_fkey(*), payments(*), fittings(*), tasks(*, staff:profiles!tasks_staff_id_fkey(*))";

function sortByDate<T extends { date: string }>(rows: T[] | null | undefined) {
  return [...(rows ?? [])].sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime());
}

function serializeFullOrder(o: Record<string, any>,policy: StudioDataPolicy,userId:string) {
  return {
    ...scopedOrder({
      ...o,
      payments: sortByDate(o.payments),
      fittings: sortByDate(o.fittings),
    },policy),
    tasks: [...(o.tasks ?? [])]
      .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())
      .filter(t=>policy.allOrders || t.staff_id===userId)
      .map(t=>scopedTask(t,policy.owner)),
  };
}

// GET /api/orders/[id] — single order with full relations
export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const ctx = await getTenant();
  if (!ctx) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { id } = await params;
  const policy = await studioDataAccess(ctx);
  const key = req.nextUrl.searchParams.get("scope")==="board" ? "board" : "orders";
  if (!policy?.access(key).view) return NextResponse.json({error:"Order access is not enabled."},{status:403});
  const canSeeAll = policy.allOrders;
  let query = ctx.db.from("orders").select(ORDER_SELECT).eq("id", id).eq("shop_id", ctx.shopId);
  if (!canSeeAll) {
    query = query.or(`assigned_staff_id.eq.${ctx.userId},assigned_staff_id.is.null`);
  }
  const { data: order, error } = await query.maybeSingle();
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  if (!order) return NextResponse.json({ error: "Order not found" }, { status: 404 });

  return NextResponse.json(serializeFullOrder(order,policy,ctx.userId));
}

// PATCH /api/orders/[id] — partial update (esp. status)
export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const ctx = await getTenant();
  if (!ctx) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { id } = await params;
  const policy = await studioDataAccess(ctx);
  const key = req.nextUrl.searchParams.get("scope")==="board" ? "board" : "orders";
  if (!policy?.access(key).edit) return NextResponse.json({error:"Order editing is not enabled."},{status:403});
  const canSeeAll = policy.allOrders;
  let existingQuery = ctx.db
    .from("orders")
    .select("id, status, production_stage, production_log, customer_id, garment_design")
    .eq("id", id)
    .eq("shop_id", ctx.shopId);
  if (!canSeeAll) {
    existingQuery = existingQuery.or(
      `assigned_staff_id.eq.${ctx.userId},assigned_staff_id.is.null`
    );
  }
  const { data: existing } = await existingQuery.maybeSingle();
  if (!existing) return NextResponse.json({ error: "Order not found" }, { status: 404 });

  const body = await req.json().catch(() => null);
  if (!body || typeof body !== "object") {
    return NextResponse.json({ error: "A valid update is required." }, { status: 400 });
  }
  if (key==="board" && !policy.owner && Object.keys(body).some(k=>!["status","productionStage","stageUpdate"].includes(k))) return NextResponse.json({error:"Board may only change production status."},{status:403});
  // Production roles (staff/trainer/trainee) move orders along; money, customer,
  // assignment, scheduling and priority stay owner-only. Enforced here, not just in the UI.
  if (ctx.role !== "madam") {
    const allowed = new Set(["status", "productionStage", "stageUpdate", "notes", "designImage"]);
    for (const k of Object.keys(body)) if (!allowed.has(k)) delete (body as Record<string, unknown>)[k];
  }
  // Picking a detailed stage sets the matching status; picking a plain status starts
  // the order at that status's first stage. (Same rules the board uses.)
  if (body.productionStage !== undefined && body.productionStage !== null && !isProductionStage(body.productionStage)) {
    return NextResponse.json({ error: "That production stage is not recognised." }, { status: 400 });
  }
  let productionLog: Record<string, unknown> | undefined;
  const su = body.stageUpdate as { stage?: unknown; state?: unknown } | undefined;
  if (su !== undefined) {
    // One stage ticked, skipped ("not needed") or reopened; the current stage and status follow.
    if (
      !su || typeof su !== "object" ||
      typeof su.stage !== "string" || !ALL_STAGES.includes(su.stage) ||
      !["done", "skipped", "pending"].includes(su.state as string)
    ) {
      return NextResponse.json({ error: "That stage update is not valid." }, { status: 400 });
    }
    const { data: me } = await ctx.db.from("profiles").select("full_name").eq("id", ctx.userId).maybeSingle();
    const log = applyStageState(
      logOf({ status: existing.status, productionStage: existing.production_stage, productionLog: existing.production_log }),
      su.stage,
      su.state as "done" | "skipped" | "pending",
      me?.full_name ?? undefined
    );
    const next = resolveMove(
      { status: existing.status, productionStage: existing.production_stage },
      { productionStage: currentStageOf(log) }
    );
    body.status = next.status;
    body.productionStage = next.productionStage;
    productionLog = log;
  } else if (body.status !== undefined || body.productionStage !== undefined) {
    const next = resolveMove(
      { status: existing.status, productionStage: existing.production_stage },
      { status: body.status, productionStage: body.productionStage }
    );
    body.status = next.status;
    body.productionStage = next.productionStage;
    if (next.productionStage !== (existing.production_stage ?? null)) {
      // Moved on the board: earlier stages count as done, this one and later are outstanding.
      if (next.productionStage === null) productionLog = {};
      else {
        const { data: me } = await ctx.db.from("profiles").select("full_name").eq("id", ctx.userId).maybeSingle();
        productionLog = logForStageMove(
          logOf({ status: existing.status, productionStage: existing.production_stage, productionLog: existing.production_log }),
          next.productionStage,
          me?.full_name ?? undefined
        );
      }
    }
  }
  // Preserve legacy orders without inspections; block release after a recorded failure.
  const releaseStatuses = ["Ready", "Collected/Delivered", "Completed"];
  const releaseStages = ["Final Approval", "Ready for Collection/Delivery", "Collected/Delivered"];
  const enteringRelease = (body.status !== undefined && body.status !== existing.status && releaseStatuses.includes(body.status)) ||
    (body.productionStage !== undefined && body.productionStage !== existing.production_stage && releaseStages.includes(body.productionStage)) ||
    (su !== undefined && su.state !== "pending" && releaseStages.includes(String(su.stage)));
  if (enteringRelease) {
    const { rows } = await getPool().query(
      "select q.outcome from private.order_quality_inspections q join public.orders o on o.id=q.order_id where o.id::text=$1 and o.shop_id=$2 order by q.created_at desc,q.id desc limit 1",
      [id,ctx.shopId]
    );
    if (rows[0]?.outcome === "rework") return NextResponse.json({error:"Quality inspection failed. Correct the defects and record a passing reinspection before final approval or release."},{status:409});
  }
  const statusChanged = body.status !== undefined && body.status !== existing.status;

  const data: Database["public"]["Tables"]["orders"]["Update"] = {};
  if (body.garmentDesign !== undefined) data.garment_design = body.garmentDesign;
  if (body.orderDate !== undefined)
    data.order_date = body.orderDate ? new Date(body.orderDate).toISOString() : new Date().toISOString();
  if (body.deliveryDate !== undefined)
    data.delivery_date = body.deliveryDate ? new Date(body.deliveryDate).toISOString() : null;
  if (body.status !== undefined) data.status = body.status;
  if (body.productionStage !== undefined) data.production_stage = body.productionStage;
  if (productionLog !== undefined) data.production_log = productionLog;
  if (body.designImage !== undefined) {
    const image = cleanImageRef(body.designImage);
    if (image === undefined) {
      return NextResponse.json({ error: "The picture must be an uploaded image or a web link." }, { status: 400 });
    }
    data.design_image = image;
  }
  if (body.sellingPrice !== undefined) data.selling_price = Number(body.sellingPrice) || 0;
  if (body.fabricCost !== undefined) data.fabric_cost = Number(body.fabricCost) || 0;
  if (body.labourCost !== undefined) data.labour_cost = Number(body.labourCost) || 0;
  if (body.otherCost !== undefined) data.other_cost = Math.max(0, Number(body.otherCost) || 0);
  if (body.markupPercent !== undefined)
    data.markup_percent =
      body.markupPercent === null || body.markupPercent === ""
        ? null
        : Math.min(1000, Math.max(0, Number(body.markupPercent) || 0));
  if (body.suggestedPrice !== undefined)
    data.suggested_price =
      body.suggestedPrice === null || body.suggestedPrice === ""
        ? null
        : Math.max(0, Number(body.suggestedPrice) || 0);
  if (body.notes !== undefined) data.notes = body.notes;
  if (body.priority !== undefined) data.priority = body.priority;
  if (body.assignedStaffId !== undefined) {
    if (body.assignedStaffId) {
      const { data: staff } = await ctx.db
        .from("profiles")
        .select("id")
        .eq("id", body.assignedStaffId)
        .eq("shop_id", ctx.shopId)
        .maybeSingle();
      data.assigned_staff_id = staff ? body.assignedStaffId : null;
    } else {
      data.assigned_staff_id = null;
    }
  }
  if (body.customerId !== undefined) {
    const { data: customer } = await ctx.db
      .from("customers")
      .select("id")
      .eq("id", body.customerId)
      .eq("shop_id", ctx.shopId)
      .maybeSingle();
    if (customer) data.customer_id = body.customerId;
  }

  const { data: updated, error } = await ctx.db
    .from("orders")
    .update(data)
    .eq("id", id)
    .select(ORDER_SELECT)
    .single();
  if (error) {
    if(error.code==="23514"&&/quality|reinspect|Reopen production/i.test(error.message))return NextResponse.json({error:error.message},{status:409});
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
  if (statusChanged) {
    const msg = statusChangeMessage(existing.garment_design, existing.status, updated.status);
    const type =
      updated.status === "Ready"
        ? "ready_for_collection"
        : updated.status === "Collected/Delivered" || updated.status === "Completed"
          ? "delivered"
          : "status_change";
    await notifyCustomer(ctx.db, {
      shopId: ctx.shopId,
      customerId: existing.customer_id,
      orderId: id,
      type,
      title: msg.title,
      body: msg.body,
      statusFrom: existing.status,
      statusTo: updated.status,
    });
  }

  return NextResponse.json(serializeFullOrder(updated,policy,ctx.userId));
}

// DELETE /api/orders/[id] → { ok: true }
// Owner only. Payments, fittings and tasks cascade from the order row.
export async function DELETE(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const ctx = await getTenant();
  if (!ctx) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (ctx.role !== "madam") {
    return NextResponse.json(
      { error: "Only the studio owner can delete an order." },
      { status: 403 }
    );
  }

  const { id } = await params;
  const { data: existing } = await ctx.db
    .from("orders")
    .select("id")
    .eq("id", id)
    .eq("shop_id", ctx.shopId)
    .maybeSingle();
  if (!existing) return NextResponse.json({ error: "Order not found" }, { status: 404 });

  const { error } = await ctx.db
    .from("orders")
    .delete()
    .eq("id", id)
    .eq("shop_id", ctx.shopId);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  return NextResponse.json({ ok: true });
}
