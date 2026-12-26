import { verifyNativeAccess } from "@/lib/native/authorization";
import { NativeRequestClient } from "@/lib/native/request-client";
import { nativeHeaders, nativeOriginAllowed, nativePreflight, readNativeJson } from "@/lib/native/http";
import { effectiveAccess } from "@/lib/role-access.server";
import { getPlanEntitlements } from "@/lib/plans";
import { buildMeasurementData } from "@/lib/db/measurement-input";
import { serializeMeasurementSet } from "@/lib/db/serializers";
import { getPool } from "@/lib/db/pool";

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
    const [permission,settings,shops] = await Promise.all([
      effectiveAccess(identity.role,"customers"),
      getPool().query("select enabled from public.system_menu_settings where menu_key=$1",["customers"]),
      getPool().query("select plan,trial_ends_at,subscription_ends_at from public.shops where id=$1 and suspended_at is null",[identity.shopId]),
    ]);
    if (!permission.view || !permission.edit || settings.rows.some(row=>row.enabled===false)) return reply({error:"Forbidden"},403);
    const shop = shops.rows[0];
    if (!shop || !getPlanEntitlements(shop.plan,shop.trial_ends_at,new Date(),null,shop.subscription_ends_at).canWrite("customers")) return reply({error:"Studio is view-only",code:"PLAN_VIEW_ONLY"},403);
    const input = await readNativeJson(request);
    if (!input.ok) return reply({error:"Invalid request"},input.status);
    const {customerId} = input.body;
    if (typeof customerId !== "string" || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(customerId)) return reply({error:"Invalid customer"},400);
    const fields = ["bust","waist","hip","shoulder","length","sleeve","inseam","neck","height","acrossBack","upperArm","wrist","thigh","outseam"] as const;
    const body: Record<string,unknown> = {status:"Draft",garmentType:input.body.garmentType,notes:input.body.notes};
    let count = 0;
    for (const field of fields) {
      const value = input.body[field];
      if (value === undefined || value === null || value === "") continue;
      if (typeof value !== "number" || !Number.isFinite(value) || value <= 0 || value > 1000) return reply({error:"Invalid measurement"},400);
      body[field] = value;
      count++;
    }
    if (!count || input.body.unit !== "cm") return reply({error:"Enter at least one measurement in centimetres"},400);
    const built = buildMeasurementData(body,{partial:false});
    if (!built.ok) return reply({error:built.error},400);
    const db = new NativeRequestClient(authorization);
    const [customer] = await db.run("select id from public.customers where id=$1 and shop_id=$2",[customerId,identity.shopId]);
    if (!customer) return reply({error:"Customer not found"},404);
    const result = await db.from("measurement_sets").insert({...built.data,shop_id:identity.shopId,customer_id:customerId,staff_id:identity.userId,unit:"cm"}).select("*").single();
    if (result.error || !result.data) return reply({error:"Unable to save measurement"},503);
    return reply({measurement:serializeMeasurementSet(result.data)},201);
  } catch {
    return reply({error:"Service unavailable"},503);
  }
}
