import { verifyNativeAccess } from "@/lib/native/authorization";
import { NativeRequestClient } from "@/lib/native/request-client";
import { nativeHeaders, nativeOriginAllowed, nativePreflight } from "@/lib/native/http";
import { accessMapForRole } from "@/lib/role-access.server";
import { getPool } from "@/lib/db/pool";

export const dynamic = "force-dynamic";
export const OPTIONS = nativePreflight;

export async function POST(request: Request) {
  const headers = nativeHeaders(request);
  const reply = (body: object, status: number) => Response.json(body, { status, headers });
  if (process.env.SEW_NATIVE_AUTH_ENABLED !== "1") return reply({ error: "Unavailable" }, 404);
  if (!nativeOriginAllowed(request)) return reply({ error: "Forbidden" }, 403);
  try {
    const authorization = request.headers.get("authorization");
    const identity = await verifyNativeAccess(authorization);
    if (!identity) return reply({ error: "Unauthorized" }, 401);
    const [{access}, settings] = await Promise.all([
      accessMapForRole(identity.role),
      getPool().query("select menu_key, enabled from public.system_menu_settings"),
    ]);
    const disabled = new Set(settings.rows.filter(row => row.enabled === false).map(row => row.menu_key));
    if (disabled.has("dashboard") || !access.dashboard?.view) return reply({error:"Forbidden"},403);
    // Studio-wide aggregates are owner-only until staff assignment policies are validated.
    const metrics: {key:string;label:string;value:number}[] = [];
    if (identity.role === "madam") {
      const db = new NativeRequestClient(authorization);
      const definitions = [
        {key:"customers",label:"Customers",sql:"select count(*)::int as total from public.customers where shop_id = $1"},
        {key:"orders",label:"Orders",sql:"select count(*)::int as total from public.orders where shop_id = $1"},
        {key:"tasks",label:"Tasks",sql:"select count(*)::int as total from public.tasks where shop_id = $1"},
      ] as const;
      for (const item of definitions) {
        if (disabled.has(item.key) || !access[item.key]?.view) continue;
        const rows = await db.run(item.sql,[identity.shopId]);
        metrics.push({key:item.key,label:item.label,value:Number(rows[0].total)});
      }
    }
    return reply({metrics},200);
  } catch {
    return reply({error:"Service unavailable"},503);
  }
}
