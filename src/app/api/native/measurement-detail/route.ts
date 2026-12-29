import { verifyNativeAccess } from "@/lib/native/authorization";
import { NativeRequestClient } from "@/lib/native/request-client";
import { nativeHeaders, nativeOriginAllowed, nativePreflight, readNativeJson } from "@/lib/native/http";
import { effectiveAccess } from "@/lib/role-access.server";
import { getPool } from "@/lib/db/pool";
import { serializeMeasurementSet } from "@/lib/db/serializers";

export const dynamic = "force-dynamic";
export const OPTIONS = nativePreflight;

export async function POST(request: Request) {
  const headers = nativeHeaders(request);
  const reply = (body: object, status: number) => Response.json(body,{status,headers});
  if (process.env.SEW_NATIVE_AUTH_ENABLED !== "1") return reply({error:"Unavailable"},404);
  if (!nativeOriginAllowed(request)) return reply({error:"Forbidden"},403);
  try {
    const authorization = request.headers.get("authorization");
    const identity = await verifyNativeAccess(authorization);
    if (!identity) return reply({error:"Unauthorized"},401);
    if (identity.role !== "madam") return reply({error:"Forbidden"},403);
    const [permission,settings] = await Promise.all([
      effectiveAccess(identity.role,"customers"),
      getPool().query("select enabled from public.system_menu_settings where menu_key=$1",["customers"]),
    ]);
    if (!permission.view || settings.rows.some(row=>row.enabled===false)) return reply({error:"Forbidden"},403);
    const input = await readNativeJson(request);
    if (!input.ok) return reply({error:"Invalid request"},input.status);
    const {id,customerId} = input.body;
    const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    if (typeof id !== "string" || typeof customerId !== "string" || !uuid.test(id) || !uuid.test(customerId)) return reply({error:"Invalid identifier"},400);
    const db = new NativeRequestClient(authorization);
    const [measurement] = await db.run("select m.* from public.measurement_sets m join public.customers c on c.id=m.customer_id and c.shop_id=m.shop_id where m.shop_id=$1 and m.customer_id=$2 and m.id=$3",[identity.shopId,customerId,id]);
    if (!measurement) return reply({error:"Measurement not found"},404);
    return reply({measurement:serializeMeasurementSet(measurement)},200);
  } catch {
    return reply({error:"Service unavailable"},503);
  }
}
