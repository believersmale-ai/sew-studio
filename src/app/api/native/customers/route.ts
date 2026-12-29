import { verifyNativeAccess } from "@/lib/native/authorization";
import { NativeRequestClient } from "@/lib/native/request-client";
import { nativeHeaders, nativeOriginAllowed, nativePreflight, readNativeJson } from "@/lib/native/http";
import { effectiveAccess } from "@/lib/role-access.server";
import { getPool } from "@/lib/db/pool";

export const dynamic = "force-dynamic";
export const OPTIONS = nativePreflight;

export async function POST(request: Request) {
  const headers = nativeHeaders(request);
  const reply = (body: object, status: number) => Response.json(body, { status, headers });
  if (process.env.SEW_NATIVE_AUTH_ENABLED !== "1") return reply({error:"Unavailable"},404);
  if (!nativeOriginAllowed(request)) return reply({error:"Forbidden"},403);
  try {
    const authorization = request.headers.get("authorization");
    const identity = await verifyNativeAccess(authorization);
    if (!identity) return reply({error:"Unauthorized"},401);
    // Owner-only until staff-specific customer assignment policies are validated.
    if (identity.role !== "madam") return reply({error:"Forbidden"},403);
    const permission = await effectiveAccess(identity.role,"customers");
    const settings = await getPool().query("select enabled from public.system_menu_settings where menu_key = $1",["customers"]);
    if (!permission.view || settings.rows.some(row=>row.enabled === false)) return reply({error:"Forbidden"},403);
    const input = await readNativeJson(request);
    if (!input.ok) return reply({error:"Invalid request"},input.status);
    const search = input.body.search ?? "";
    const offset = input.body.offset ?? 0;
    if (typeof search !== "string" || search.length > 100 || typeof offset !== "number" || !Number.isSafeInteger(offset) || offset < 0 || offset > 100000) return reply({error:"Invalid search"},400);
    const db = new NativeRequestClient(authorization);
    const rows = await db.run(
      "select id, name, status from public.customers where shop_id = $1 and strpos(lower(name),lower($2)) > 0 order by name,id limit 51 offset $3",
      [identity.shopId,search.trim(),offset]
    );
    return reply({customers:rows.slice(0,50),nextOffset:rows.length>50?offset+50:null},200);
  } catch {
    return reply({error:"Service unavailable"},503);
  }
}
