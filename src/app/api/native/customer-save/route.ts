import { verifyNativeAccess } from "@/lib/native/authorization";
import { NativeRequestClient } from "@/lib/native/request-client";
import { nativeHeaders, nativeOriginAllowed, nativePreflight, readNativeJson } from "@/lib/native/http";
import { effectiveAccess } from "@/lib/role-access.server";
import { getPlanEntitlements } from "@/lib/plans";
import { getPool } from "@/lib/db/pool";

export const dynamic = "force-dynamic";
export const OPTIONS = nativePreflight;

export async function POST(request: Request) {
  const headers = nativeHeaders(request);
  const reply = (body: object,status:number) => Response.json(body,{status,headers});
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
    const shop=shops.rows[0];
    if (!shop || !getPlanEntitlements(shop.plan,shop.trial_ends_at,new Date(),null,shop.subscription_ends_at).canWrite("customers")) return reply({error:"Studio is view-only",code:"PLAN_VIEW_ONLY"},403);
    const input=await readNativeJson(request);
    if (!input.ok) return reply({error:"Invalid request"},input.status);
    const {id,name}=input.body;
    if (id !== undefined && (typeof id !== "string" || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id))) return reply({error:"Invalid customer"},400);
    if (typeof name !== "string" || !name.trim() || name.trim().length>200) return reply({error:"Valid name required"},400);
    const data: Record<string,unknown>={name:name.trim()};
    for (const [key,max] of Object.entries({phone:40,email:254,whatsapp:40,city:120,country:120})) {
      if (!Object.prototype.hasOwnProperty.call(input.body,key)) continue;
      const value=input.body[key];
      if (value!==null && (typeof value!=="string" || value.length>max)) return reply({error:"Invalid "+key},400);
      if (key==="email" && typeof value==="string" && value.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim())) return reply({error:"Invalid email"},400);
      data[key]=typeof value==="string"?value.trim()||null:null;
    }
    const db=new NativeRequestClient(authorization);
    const result=id===undefined
      ? await db.from("customers").insert({...data,shop_id:identity.shopId,status:"Active",loyalty_points:0}).select("id,name,phone,email,whatsapp,city,country,status").single()
      : await db.from("customers").update(data).eq("id",id).eq("shop_id",identity.shopId).select("id,name,phone,email,whatsapp,city,country,status").maybeSingle();
    if (result.error) return reply({error:"Unable to save customer"},503);
    if (!result.data) return reply({error:"Customer not found"},404);
    return reply({customer:result.data},id===undefined?201:200);
  } catch {
    return reply({error:"Service unavailable"},503);
  }
}
