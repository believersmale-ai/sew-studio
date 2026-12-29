import { verifyNativeAccess } from "@/lib/native/authorization";
import { NativeRequestClient } from "@/lib/native/request-client";
import { nativeHeaders, nativeOriginAllowed, nativePreflight, readNativeJson } from "@/lib/native/http";
import { accessMapForRole } from "@/lib/role-access.server";
import { getPool } from "@/lib/db/pool";

export const dynamic = "force-dynamic";
export const OPTIONS = nativePreflight;

export async function POST(request: Request) {
  const headers = nativeHeaders(request);
  const reply = (body: object, status: number) => Response.json(body, {status,headers});
  if (process.env.SEW_NATIVE_AUTH_ENABLED !== "1") return reply({error:"Unavailable"},404);
  if (!nativeOriginAllowed(request)) return reply({error:"Forbidden"},403);
  try {
    const authorization = request.headers.get("authorization");
    const identity = await verifyNativeAccess(authorization);
    if (!identity) return reply({error:"Unauthorized"},401);
    if (identity.role !== "madam") return reply({error:"Forbidden"},403);
    const [{access},settings] = await Promise.all([
      accessMapForRole(identity.role),
      getPool().query("select menu_key, enabled from public.system_menu_settings"),
    ]);
    const disabled = new Set(settings.rows.filter(row=>row.enabled===false).map(row=>row.menu_key));
    if (disabled.has("customers") || !access.customers?.view) return reply({error:"Forbidden"},403);
    const input = await readNativeJson(request);
    if (!input.ok) return reply({error:"Invalid request"},input.status);
    const id = input.body.id;
    if (typeof id !== "string" || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) return reply({error:"Invalid customer"},400);
    const db = new NativeRequestClient(authorization);
    const args = [identity.shopId,id];
    const [customer] = await db.run("select id,name,phone,email,whatsapp,city,country,status from public.customers where shop_id=$1 and id=$2",args);
    if (!customer) return reply({error:"Customer not found"},404);
    const measurements = await db.run("select id,date_taken from public.measurement_sets where shop_id=$1 and customer_id=$2 order by date_taken desc,id limit 60",args);
    const orders = !disabled.has("orders") && access.orders?.view
      ? await db.run("select id,garment_design,order_date from public.orders where shop_id=$1 and customer_id=$2 order by order_date desc,id limit 50",args)
      : null;
    return reply({customer,measurements,orders},200);
  } catch {
    return reply({error:"Service unavailable"},503);
  }
}
