import { NextResponse } from "next/server";
import type { Database } from "@/lib/db/database.types";
import { getTenant } from "@/lib/db/session";
import { serializeOrder, serializeSettings } from "@/lib/db/serializers";
import { cleanImageRef } from "@/lib/image-ref";
import { orderOverheadMargin, overheadRecoveryRatePercent } from "@/lib/format.ts";
import { validLines } from "@/lib/order-cost-reconciliation";

const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const ORDER_SELECT = "*, customer:customers(*), assigned_staff:profiles!orders_assigned_staff_id_fkey(*), payments(*), fittings(*)";

// POST /api/orders — create a new order
export async function saveStudioOrder(req: Request, requireRequestId = false) {
  const ctx = await getTenant();
  if (!ctx) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  // Mirrors the UI rule (canCreateOrders): only the studio owner creates orders.
  if (ctx.role !== "madam") {
    return NextResponse.json({ error: "Only the studio owner can create orders." }, { status: 403 });
  }

  const body = await req.json().catch(() => null);
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return NextResponse.json({ error: "A valid order is required.", code: "ORDER_SAVE_REJECTED" }, { status: 400 });
  }

  const requestId = body.requestId;
  if ((requireRequestId || requestId !== undefined) &&
      (typeof requestId !== "string" || !UUID_V4.test(requestId))) {
    return NextResponse.json({ error: "Invalid order save identifier.", code: "ORDER_SAVE_REJECTED" }, { status: 400 });
  }

  try {
    return await ctx.db.withTransaction(async (db) => {
      if (requestId) {
        // Serialize only requests for the same attempt. Once this lock is acquired,
        // a previous writer has either committed both rows or rolled back both.
        await db.run("select pg_advisory_xact_lock(hashtextextended($1::text, 0))", [requestId.toLowerCase()]);
        const { data: existing, error } = await db.from("orders").select(ORDER_SELECT)
          .eq("id", requestId).eq("shop_id", ctx.shopId).maybeSingle();
        if (error) throw error;
        if (existing) {
          if (existing.customer_id !== body.customerId || existing.garment_design !== body.garmentDesign) {
            return NextResponse.json({ error: "This save ID belongs to a different order.", code: "ORDER_SAVE_CONFLICT" }, { status: 409 });
          }
          return NextResponse.json({ ...serializeOrder(existing), saveOutcome: "recovered" });
        }
      }
      const { data: customer, error: customerError } = await db
        .from("customers")
        .select("id")
        .eq("id", body.customerId)
        .eq("shop_id", ctx.shopId)
        .maybeSingle();
      if (customerError) throw customerError;
      if (!customer) {
        return NextResponse.json({ error: "Customer not found in this shop", code: "ORDER_SAVE_REJECTED" }, { status: 404 });
      }

      const designImage = cleanImageRef(body.designImage);
      if (designImage === undefined) {
        return NextResponse.json({ error: "The picture must be an uploaded image or a web link.", code: "ORDER_SAVE_REJECTED" }, { status: 400 });
      }

      const data: Database["public"]["Tables"]["orders"]["Insert"] = {
        ...(requestId ? { id: requestId } : {}),
        shop_id: ctx.shopId,
        customer_id: body.customerId,
        garment_design: body.garmentDesign,
        order_date: body.orderDate ? new Date(body.orderDate).toISOString() : new Date().toISOString(),
        delivery_date: body.deliveryDate ? new Date(body.deliveryDate).toISOString() : null,
        status: body.status || "Enquiry",
        selling_price: Number(body.sellingPrice) || 0,
        fabric_cost: Number(body.fabricCost) || 0,
        customer_supplied_fabric: typeof body.customerSuppliedFabric==="boolean"?body.customerSuppliedFabric:null,
        labour_cost: Number(body.labourCost) || 0,
        other_cost: Math.max(0, Number(body.otherCost) || 0),
        markup_percent:
          body.markupPercent === undefined || body.markupPercent === null || body.markupPercent === ""
            ? null
            : Math.min(1000, Math.max(0, Number(body.markupPercent) || 0)),
        suggested_price:
          body.suggestedPrice === undefined || body.suggestedPrice === null || body.suggestedPrice === ""
            ? null
            : Math.max(0, Number(body.suggestedPrice) || 0),
        notes: body.notes || null,
        priority: body.priority || "Medium",
        design_image: designImage,
      };

      if (body.assignedStaffId) {
        const { data: staff } = await db
          .from("profiles")
          .select("id")
          .eq("id", body.assignedStaffId)
          .eq("shop_id", ctx.shopId)
          .maybeSingle();
        if (staff) data.assigned_staff_id = body.assignedStaffId;
      }

      const quoteLines = typeof body.quoteCostLines==="string" ? (()=>{try{return validLines(JSON.parse(body.quoteCostLines))}catch{return null}})() : null;
      if(body.quoteCostLines && (!quoteLines || !quoteLines.length))return NextResponse.json({error:"Invalid quote cost breakdown.", code:"ORDER_SAVE_REJECTED"},{status:400});
      const {data:rawSettings,error:settingsError}=await db.from("settings").select("*").eq("shop_id",ctx.shopId).maybeSingle();
      if(settingsError) throw settingsError;
      const costing=rawSettings?serializeSettings(rawSettings):null;
      const method=costing?.overheadAllocationMethod??"material";
      const rate=overheadRecoveryRatePercent(costing);
      if(method==="revenue" && !(Number(costing?.overheadRevenueBasis)>0))return NextResponse.json({error:"Enter expected monthly sales revenue in Settings.", code:"ORDER_SAVE_REJECTED"},{status:400});
      const overhead=orderOverheadMargin({fabricCost:Number(body.fabricCost)||0,labourCost:Number(body.labourCost)||0,otherCost:Number(body.otherCost)||0,markupPercent:data.markup_percent},costing);
      Object.assign(data,{overhead_allocation_method:method,overhead_rate_snapshot:rate,overhead_amount_snapshot:overhead});
      const { data: created, error } = await db
        .from("orders")
        .insert(data)
        .select(ORDER_SELECT)
        .single();
      if (error || !created) throw error ?? new Error("Order insert returned no row");

      // Preserve the agreed price and original cost assumptions, independent of later Settings changes.
      const estimatedLines = (quoteLines ?? [
        {key:"materials",label:"Fabric / materials",amount:Math.max(0,Number(body.fabricCost)||0)},
        {key:"labour",label:"Labour",amount:Math.max(0,Number(body.labourCost)||0)},
        {key:"other",label:"Other production costs",amount:Math.max(0,Number(body.otherCost)||0)},
      ]).filter(line=>line.key!=="overhead");
      estimatedLines.push({key:"overhead",label:"Studio overhead allocation",amount:overhead});
      const {error:snapshotError}=await db.from("order_cost_reconciliations").insert({
        shop_id:ctx.shopId,order_id:created.id,quoted_price:Math.max(0,Number(body.sellingPrice)||0),estimated_lines:estimatedLines
      });
      if (snapshotError) throw snapshotError;
      return NextResponse.json(
        requestId ? { ...serializeOrder(created), saveOutcome: "created" } : serializeOrder(created),
        { status: 201 },
      );
    });
  } catch (error) {
    console.error("[order save] transaction failed", error instanceof Error ? error.message : error);
    return NextResponse.json({ error: "The order save could not be confirmed." }, { status: 500 });
  }
}
