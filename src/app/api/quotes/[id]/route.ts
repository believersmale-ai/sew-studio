import { getTenant } from "@/lib/db/session";
import { dateOrNull, money, text } from "@/lib/db/studio-modules";
import { serializeQuote } from "@/lib/db/quotes";

type Ctx = { params: Promise<{ id: string }> };
const STATUSES = ["Draft", "Sent", "Accepted", "Declined"];

async function owner() {
  const ctx = await getTenant();
  if (!ctx) return { error: Response.json({ error: "Unauthorized" }, { status: 401 }) };
  if (ctx.role !== "madam") return { error: Response.json({ error: "Only the studio owner can change quotes." }, { status: 403 }) };
  return { ctx };
}

export async function PATCH(req: Request, { params }: Ctx) {
  const a = await owner();
  if ("error" in a) return a.error;
  const { id } = await params;
  const body = await req.json().catch(() => ({}));
  if (body.pricing && typeof body.pricing === "object" && !Array.isArray(body.pricing)) {
    const pricing = body.pricing;
    if ("status" in body || "validUntil" in body || "notes" in body) {
      return Response.json({ error: "Save quote pricing separately from other changes." }, { status: 400 });
    }
    const garment = text(pricing.garment, 200);
    const total = money(pricing.total);
    if (!garment || total <= 0 || !pricing.inputs || typeof pricing.inputs !== "object" || Array.isArray(pricing.inputs)) {
      return Response.json({ error: "Add valid garment pricing before saving." }, { status: 400 });
    }
    let customerId: string | null = null;
    if (pricing.customerId) {
      const { data: customer } = await a.ctx.db.from("customers").select("id").eq("id", String(pricing.customerId)).eq("shop_id", a.ctx.shopId).maybeSingle();
      if (!customer) return Response.json({ error: "Customer not found." }, { status: 404 });
      customerId = customer.id;
    }
    const { data, error } = await a.ctx.db.from("quotes").update({
      garment, total, inputs: pricing.inputs, customer_id: customerId,
      customer_name: text(pricing.customerName, 120) || null,
      deposit: money(pricing.deposit), valid_until: dateOrNull(pricing.validUntil),
    }).eq("id", id).eq("shop_id", a.ctx.shopId).eq("status", "Draft").select("*").maybeSingle();
    if (error) return Response.json({ error: "Could not update the quote." }, { status: 500 });
    if (!data) return Response.json({ error: "Only an existing draft can be updated. Refresh the quote list and save a copy if needed." }, { status: 409 });
    return Response.json(serializeQuote(data));
  }
  const patch: Record<string, unknown> = {};
  if ("status" in body) {
    if (!STATUSES.includes(body.status)) return Response.json({ error: "Invalid status." }, { status: 400 });
    patch.status = body.status;
  }
  if ("validUntil" in body) patch.valid_until = dateOrNull(body.validUntil);
  if ("notes" in body) patch.notes = text(body.notes, 1000) || null;
  if (!Object.keys(patch).length) return Response.json({ error: "Nothing to update." }, { status: 400 });
  const { data, error } = await a.ctx.db.from("quotes").update(patch).eq("id", id).eq("shop_id", a.ctx.shopId).select("*").maybeSingle();
  if (error) return Response.json({ error: error.message }, { status: 500 });
  if (!data) return Response.json({ error: "Quote not found." }, { status: 404 });
  return Response.json(serializeQuote(data));
}

export async function DELETE(_req: Request, { params }: Ctx) {
  const a = await owner();
  if ("error" in a) return a.error;
  const { id } = await params;
  const { error } = await a.ctx.db.from("quotes").delete().eq("id", id).eq("shop_id", a.ctx.shopId);
  if (error) return Response.json({ error: error.message }, { status: 500 });
  return Response.json({ ok: true });
}
