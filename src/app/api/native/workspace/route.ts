import { verifyNativeAccess } from "@/lib/native/authorization";
import { nativeHeaders, nativeOriginAllowed, nativePreflight } from "@/lib/native/http";
import { MENU_DEFINITIONS } from "@/lib/menu-config";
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
    const identity = await verifyNativeAccess(request.headers.get("authorization"));
    if (!identity) return reply({ error: "Unauthorized" }, 401);
    const [{ access }, settings] = await Promise.all([
      accessMapForRole(identity.role),
      getPool().query("select menu_key, enabled from public.system_menu_settings"),
    ]);
    const disabled = new Set(settings.rows.filter(row => row.enabled === false).map(row => row.menu_key));
    const navigation = MENU_DEFINITIONS.filter(({key}) => !disabled.has(key) && access[key]?.view)
      .map(({key,label,section}) => ({key,label:key === "accra-runs" ? "Market Runs" : label,section}));
    return reply({ userId: identity.userId, shopId: identity.shopId, studioName: identity.studioName, role: identity.role, navigation }, 200);
  } catch {
    return reply({ error: "Service unavailable" }, 503);
  }
}
