import { getTenant } from "@/lib/db/session";
import {isInvitationOriginAllowed} from "@/lib/invitation-origin";
import { detectChannel } from "@/lib/notify";

// POST /api/customers/[id]/send-message — record an operational message only.
// This route has no provider dispatch; never mark it as externally sent.
export async function POST(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    if (!isInvitationOriginAllowed(req) || req.headers.get("sec-fetch-site")==="cross-site" || req.headers.get("content-type")?.split(";")[0].trim()!=="application/json") return Response.json({error:"Invalid request origin."},{status:403});
    const ctx = await getTenant();
    if (!ctx) return Response.json({ error: "Unauthorized" }, { status: 401 });

    const { id } = await params;
    const body = await req.json();
    const { title, body: text, channel, orderId, operationalConfirmed } = body || {};
    if (operationalConfirmed !== true) return Response.json({error:"Confirm this records a customer service, order or fitting message, not a promotion."},{status:400});
    if (channel!=null && !["whatsapp","sms","email","in_app"].includes(channel)) return Response.json({error:"Invalid channel."},{status:400});
    if (typeof text!=="string" || !text.trim() || text.length>4000 || (title!=null && (typeof title!=="string" || title.length>160))) {
      return Response.json({ error: "Message body is required." }, { status: 400 });
    }

    const { data: customer } = await ctx.db
      .from("customers")
      .select("id, whatsapp, phone, email")
      .eq("id", id)
      .eq("shop_id", ctx.shopId)
      .maybeSingle();
    if (!customer) return Response.json({ error: "Customer not found" }, { status: 404 });
    if(orderId){
      if(typeof orderId!=="string")return Response.json({error:"Order not found."},{status:404});
      const {data:matchingOrder}=await ctx.db.from("orders").select("id").eq("id",orderId).eq("customer_id",id).eq("shop_id",ctx.shopId).maybeSingle();
      if(!matchingOrder)return Response.json({error:"Order not found."},{status:404});
    }

    const resolved = channel
      ? {
          channel: channel as "whatsapp" | "sms" | "email" | "in_app",
          recipient:
            channel === "whatsapp"
              ? customer.whatsapp || ""
              : channel === "sms"
                ? customer.phone || ""
                : channel === "email"
                  ? customer.email || ""
                  : "",
        }
      : detectChannel(customer);

    const { data: notification, error } = await ctx.db
      .from("customer_notifications")
      .insert({
        shop_id: ctx.shopId,
        customer_id: id,
        order_id: orderId || null,
        type: "message",
        title: title || "Message from the studio",
        body: String(text),
        direction: "manual",
        channel: resolved.channel,
        recipient: null, // no delivery attempted; do not duplicate customer contact
        delivery_status: "logged_only",
        sent_at: new Date().toISOString(),
      })
      .select("*, order:orders(id, garment_design)")
      .single();
    if (error) throw error;

    return Response.json(
      {
        id: notification.id,
        shopId: notification.shop_id,
        customerId: notification.customer_id,
        orderId: notification.order_id,
        order: notification.order
          ? { id: notification.order.id, garmentDesign: notification.order.garment_design }
          : null,
        type: notification.type,
        title: notification.title,
        body: notification.body,
        direction: notification.direction,
        channel: notification.channel,
        recipient: notification.recipient,
        deliveryStatus: notification.delivery_status,
        sentAt: notification.sent_at,
      },
      { status: 201, headers:{"Cache-Control":"private, no-store"} }
    );
  } catch (err) {
    return Response.json({ error: "Unable to record operational message." }, { status: 500 });
  }
}
