import { NextRequest, NextResponse } from "next/server";
import type { Database } from "@/lib/db/database.types";
import { getTenant } from "@/lib/db/session";
import { studioDataAccess, scopedOrder } from "@/lib/studio-data-access";
import { saveStudioOrder } from "@/lib/save-studio-order";

const ORDER_SELECT =
  "*, customer:customers(*), assigned_staff:profiles!orders_assigned_staff_id_fkey(*), payments(*), fittings(*)";

// GET /api/orders — list orders with relations
//
// Scoped by role, not just by tenant: the owner and trainers oversee the
// whole shop, so they see every order. Staff and trainees only work their
// own assignments, so the Production Board (and any other view built on
// this endpoint) should only ever return orders assigned to them, plus
// unassigned orders that are still up for grabs. RLS already guarantees
// tenant scoping; this role-based narrowing is an app-level rule on top.
export async function GET(req: NextRequest) {
  const ctx = await getTenant();
  if (!ctx) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const policy = await studioDataAccess(ctx);
  const key = req.nextUrl.searchParams.get("scope") === "board" ? "board" : "orders";
  if (!policy?.access(key).view) return NextResponse.json({error:"Order access is not enabled."},{status:403});
  const canSeeAll = policy.allOrders;
  let query = ctx.db
    .from("orders")
    .select(ORDER_SELECT)
    .eq("shop_id", ctx.shopId);
  if (!canSeeAll) {
    query = query.or(`assigned_staff_id.eq.${ctx.userId},assigned_staff_id.is.null`);
  }
  const { data: orders, error } = await query.order("created_at", { ascending: false });
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  // Cast needed: this file's hand-maintained Relationships metadata can't
  // resolve the customer/assigned_staff/payments/fittings embeds, so
  // postgrest-js falls back to `never` even though the runtime shape (and
  // serializeOrder, which accepts a loose Record<string, any>) is correct.
  type OrderRow = Database["public"]["Tables"]["orders"]["Row"] & {
    customer: unknown;
    assigned_staff: unknown;
    payments: { date: string; [key: string]: unknown }[];
    fittings: { date: string; [key: string]: unknown }[];
  };

  // .order() on nested payments/fittings isn't available via the top-level
  // query builder for embedded resources, so sort them client-side.
  const result = (orders as unknown as OrderRow[]).map((o) =>
    scopedOrder({
      ...o,
      payments: [...(o.payments ?? [])].sort(
        (a, b) => new Date(a.date).getTime() - new Date(b.date).getTime()
      ),
      fittings: [...(o.fittings ?? [])].sort(
        (a, b) => new Date(a.date).getTime() - new Date(b.date).getTime()
      ),
    },policy)
  );
  return NextResponse.json(result,{headers:{"Cache-Control":"private, no-store"}});
}

export async function POST(req: NextRequest) {
  return saveStudioOrder(req);
}
