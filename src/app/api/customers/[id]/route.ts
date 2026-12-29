import { NextRequest, NextResponse } from "next/server";
import type { Database } from "@/lib/db/database.types";
import { studioDataAccess, scopedCustomerIds, scopedOrder } from "@/lib/studio-data-access";
import { getTenant } from "@/lib/db/session";
import {
  serializeCustomer,
  serializeOrder,
  serializeMeasurementSet,
  serializeCustomerFeedback,
  serializeStyleConcept,
} from "@/lib/db/serializers";

type Ctx = { params: Promise<{ id: string }> };

// GET /api/customers/[id] → { customer, orders, measurements, feedback, styleConcepts }
export async function GET(req: NextRequest, { params }: Ctx) {
  const ctx = await getTenant();
  if (!ctx) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { id } = await params;
  const policy=await studioDataAccess(ctx);
  if(!policy?.access("customers").view) return NextResponse.json({error:"Customer access is not enabled."},{status:403});
  if(!policy.allOrders && !(await scopedCustomerIds(ctx)).includes(id)) return NextResponse.json({error:"Customer not found"},{status:404});

  const { data: customer } = await ctx.db
    .from("customers")
    .select("*")
    .eq("id", id)
    .eq("shop_id", ctx.shopId)
    .maybeSingle();
  if (!customer) return NextResponse.json({ error: "Customer not found" }, { status: 404 });

  const [ordersRes, measurementsRes, feedbackRes, styleConceptsRes] = await Promise.all([
    ctx.db
      .from("orders")
      .select(ctx.role === "madam" ? "*, assigned_staff:profiles!orders_assigned_staff_id_fkey(*), payments(*)" : "*, assigned_staff:profiles!orders_assigned_staff_id_fkey(*)")
      .eq("customer_id", id)
      .eq("shop_id", ctx.shopId)
      .order("order_date", { ascending: false }),
    ctx.db
      .from("measurement_sets")
      .select("*, staff:profiles(id, full_name)")
      .eq("customer_id", id)
      .eq("shop_id", ctx.shopId)
      .order("date_taken", { ascending: false })
      .limit(60),
    ctx.db
      .from("customer_feedback")
      .select("*")
      .eq("customer_id", id)
      .eq("shop_id", ctx.shopId)
      .order("date", { ascending: false }),
    ctx.db
      .from("style_concepts")
      .select("*")
      .eq("customer_id", id)
      .eq("shop_id", ctx.shopId)
      .order("created_at", { ascending: false }),
  ]);

  for (const [section, result] of Object.entries({ orders: ordersRes, measurements: measurementsRes, feedback: feedbackRes, styleConcepts: styleConceptsRes })) {
    if (result.error) {
      console.error("[customer-profile] required section query failed", { section });
      return NextResponse.json({ error: "Unable to load customer data", section }, { status: 500 });
    }
  }

  // Load fittings through orders belonging to this customer and studio.
  // Quote visibility follows the existing owner-only policy.
  const orderIds = (ordersRes.data ?? []).filter(o=>policy.allOrders||o.assigned_staff_id===ctx.userId).map((order) => order.id);
  const [fittingsRes, quotesRes] = await Promise.all([
    orderIds.length
      ? ctx.db.from("fittings").select("*").in("order_id", orderIds)
      : Promise.resolve({ data: [], error: null }),
    ctx.role === "madam"
      ? ctx.db.from("quotes").select("id, customer_id, garment, total, created_at, valid_until").eq("shop_id", ctx.shopId).eq("customer_id", id).order("created_at", { ascending: false })
      : Promise.resolve({ data: [], error: null }),
  ]);
  // Fittings and quotations are supplementary profile sections. A schema mismatch,
  // missing migration or permission issue must not hide the customer record.
  if (fittingsRes.error) console.error("[customer-profile] fittings query failed");
  if (quotesRes.error) console.error("[customer-profile] quotations query failed");
  const fittingsByOrder = new Map<string, typeof fittingsRes.data>();
  for (const fitting of (fittingsRes.error ? [] : fittingsRes.data) ?? []) {
    const existing = fittingsByOrder.get(fitting.order_id) ?? [];
    existing.push(fitting);
    fittingsByOrder.set(fitting.order_id, existing);
  }

  // Cast needed: this file's hand-maintained Relationships metadata can't
  // resolve the assigned_staff embed, so postgrest-js falls back to `never`
  // even though the runtime shape (and serializeOrder, which accepts a
  // loose Record<string, any>) is correct.
  type OrderWithStaffRow = Database["public"]["Tables"]["orders"]["Row"] & Record<string, unknown>;

  const rows = ((ordersRes.data ?? []) as unknown as OrderWithStaffRow[]).filter(o=>policy.allOrders||o.assigned_staff_id===ctx.userId);
  const paymentHistory = ctx.role === "madam" && rows.every(row => Array.isArray(row.payments))
    ? rows.flatMap(row => (row.payments as Database["public"]["Tables"]["payments"]["Row"][]).map(p => ({
      id: p.id, orderId: row.id, amount: Number(p.amount), method: p.method, date: p.date,
    })))
    : null;

  return NextResponse.json({
    paymentHistory,
    customer: serializeCustomer(customer),
    orders: rows.map((o) =>
      { const order = scopedOrder({ ...o, assigned_staff: o.assigned_staff },policy); return { ...order, fittings: (fittingsByOrder.get(o.id) ?? []).map((f) => ({ id: f.id, orderId: f.order_id, date: f.date, status: f.status, notes: f.notes })) }; }
    ),
    measurements: (measurementsRes.data ?? []).map((m) => ({
      ...serializeMeasurementSet(m),
      staff: m.staff ? { id: m.staff.id, fullName: m.staff.full_name } : null,
    })),
    feedback: (feedbackRes.data ?? []).map(serializeCustomerFeedback),
    styleConcepts: (styleConceptsRes.data ?? []).map(serializeStyleConcept),
    quotes: ((quotesRes.error ? [] : quotesRes.data) ?? []).map((q) => ({ id: q.id, garment: q.garment, total: q.total, createdAt: q.created_at, validUntil: q.valid_until })),
  }, { headers: { "Cache-Control": "private, no-store" } });
}

// PATCH /api/customers/[id] → Customer
export async function PATCH(req: NextRequest, { params }: Ctx) {
  const ctx = await getTenant();
  if (!ctx) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { id } = await params;
  const policy=await studioDataAccess(ctx);
  if(!policy?.access("customers").edit) return NextResponse.json({error:"Customer editing is not enabled."},{status:403});
  if(!policy.allOrders && !(await scopedCustomerIds(ctx)).includes(id)) return NextResponse.json({error:"Customer not found"},{status:404});
  const body: Record<string, unknown> = await req.json().catch(() => ({}));

  const { data: existing } = await ctx.db
    .from("customers")
    .select("id")
    .eq("id", id)
    .eq("shop_id", ctx.shopId)
    .maybeSingle();
  if (!existing) return NextResponse.json({ error: "Customer not found" }, { status: 404 });

  const data: Database["public"]["Tables"]["customers"]["Update"] = {};
  const fieldMap: Record<string, string> = {
    name: "name",
    phone: "phone",
    email: "email",
    whatsapp: "whatsapp",
    gender: "gender",
    occupation: "occupation",
    city: "city",
    country: "country",
    entrySource: "entry_source",
    referredBy: "referred_by",
    customerType: "customer_type",
    preferredStyles: "preferred_styles",
    favouriteColours: "favourite_colours",
    coloursToAvoid: "colours_to_avoid",
    favouriteFabrics: "favourite_fabrics",
    preferredFit: "preferred_fit",
    designPreferences: "design_preferences",
    styleNotes: "style_notes",
    skinTone: "skin_tone",
    notes: "notes",
    status: "status",
  };
  for (const [key, column] of Object.entries(fieldMap)) {
    if (key in body) {
      const v = body[key];
      data[column] = v === undefined || v === null ? null : String(v);
    }
  }

  if ("height" in body) {
    const v = body.height;
    data.height = v === null || v === "" || v === undefined ? null : Number(v);
  }
  if ("weight" in body) {
    const v = body.weight;
    data.weight = v === null || v === "" || v === undefined ? null : Number(v);
  }
  if ("loyaltyPoints" in body) {
    const v = body.loyaltyPoints;
    data.loyalty_points = v === null || v === "" || v === undefined ? 0 : Number(v);
  }

  const { data: updated, error } = await ctx.db
    .from("customers")
    .update(data)
    .eq("id", id)
    .select("*")
    .single();
  if (error) return NextResponse.json({ error: "Unable to complete customer operation." }, { status: 500 });

  return NextResponse.json(serializeCustomer(updated),{headers:{"Cache-Control":"private, no-store"}});
}

// DELETE /api/customers/[id] → { ok: true }
// Owner only. orders.customer_id has no ON DELETE CASCADE, so this customer's
// orders are removed first (which cascades to their payments, fittings and
// tasks); measurements, feedback, style concepts, notes etc. cascade from the
// customer row itself.
export async function DELETE(req: NextRequest, { params }: Ctx) {
  const ctx = await getTenant();
  if (!ctx) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (ctx.role !== "madam") {
    return NextResponse.json(
      { error: "Only the studio owner can delete a customer." },
      { status: 403 }
    );
  }

  const { id } = await params;
  const { data: existing } = await ctx.db
    .from("customers")
    .select("id")
    .eq("id", id)
    .eq("shop_id", ctx.shopId)
    .maybeSingle();
  if (!existing) return NextResponse.json({ error: "Customer not found" }, { status: 404 });

  const { error: ordersError } = await ctx.db
    .from("orders")
    .delete()
    .eq("customer_id", id)
    .eq("shop_id", ctx.shopId);
  if (ordersError) return NextResponse.json({ error: "Unable to complete customer operation." }, { status: 500 });

  const { error } = await ctx.db
    .from("customers")
    .delete()
    .eq("id", id)
    .eq("shop_id", ctx.shopId);
  if (error) return NextResponse.json({ error: "Unable to complete customer operation." }, { status: 500 });

  return NextResponse.json({ ok: true });
}
