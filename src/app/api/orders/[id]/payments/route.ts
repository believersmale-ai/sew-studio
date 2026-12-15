import { getTenant } from "@/lib/db/session";
import { notifyCustomer } from "@/lib/notify";
import { serializePayment } from "@/lib/db/serializers";

export async function POST(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const ctx = await getTenant();
    if (!ctx) return Response.json({ error: "Unauthorized" }, { status: 401 });
    if (ctx.role !== "madam") {
      return Response.json({ error: "Only the studio owner can record payments." }, { status: 403 });
    }

    const { id } = await params;
    const body = await req.json().catch(() => null);
    if (!body || typeof body !== "object" || Array.isArray(body)) {
      return Response.json({ error: "A valid payment is required." }, { status: 400 });
    }
    const rawAmount = body.amount;
    const amount = typeof rawAmount === "number" || (typeof rawAmount === "string" && /^\d+(\.\d{1,2})?$/.test(rawAmount.trim())) ? Number(rawAmount) : NaN;
    if (!Number.isFinite(amount) || amount <= 0 || !Number.isSafeInteger(Math.round(amount * 100)) || Math.abs(amount * 100 - Math.round(amount * 100)) > 0.000001) {
      return Response.json({ error: "Enter a positive payment amount with at most two decimal places." }, { status: 400 });
    }
    const date = body.date == null || body.date === "" ? new Date() : typeof body.date === "string" ? new Date(body.date) : new Date(NaN);
    if (!Number.isFinite(date.getTime())) {
      return Response.json({ error: "Enter a valid payment date." }, { status: 400 });
    }

    const { data: order } = await ctx.db
      .from("orders")
      .select("id, customer_id, garment_design")
      .eq("id", id)
      .eq("shop_id", ctx.shopId)
      .maybeSingle();
    if (!order) return Response.json({ error: "Order not found" }, { status: 404 });

    const { data: payment, error } = await ctx.db
      .from("payments")
      .insert({
        order_id: id,
        amount,
        method: body.method ? String(body.method) : null,
        note: body.note ? String(body.note) : null,
        date: date.toISOString(),
      })
      .select("*")
      .single();
    if (error) throw error;

    // Notification failure must not report a committed payment as failed.
    try {
    await notifyCustomer(ctx.db, {
      shopId: ctx.shopId,
      customerId: order.customer_id,
      orderId: id,
      type: "payment_received",
      title: "Payment received",
      body: `We've received a payment of GHS ${amount.toLocaleString("en-GB")} for your order (${order.garment_design}). Thank you!`,
    });

    } catch (notificationError) {
      console.error("Payment notification failed", notificationError);
    }
    return Response.json(serializePayment(payment), { status: 201 });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Unknown error";
    return Response.json({ error: msg }, { status: 500 });
  }
}
