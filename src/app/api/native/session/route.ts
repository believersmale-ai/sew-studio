import { verifyNativeAccess } from "@/lib/native/authorization";
import { nativeHeaders, nativeOriginAllowed, nativePreflight } from "@/lib/native/http";

export const dynamic = "force-dynamic";
export const OPTIONS = nativePreflight;

// Identity only. Business data must use separately authorized tenant-scoped routes.
export async function POST(request: Request) {
  const headers = nativeHeaders(request);
  const reply = (body: object, status: number) => Response.json(body, { status, headers });
  if (process.env.SEW_NATIVE_AUTH_ENABLED !== "1") return reply({ error: "Unavailable" }, 404);
  if (!nativeOriginAllowed(request)) return reply({ error: "Forbidden" }, 403);
  try {
    const identity = await verifyNativeAccess(request.headers.get("authorization"));
    if (!identity) return reply({ error: "Unauthorized" }, 401);
    return reply({ userId: identity.userId, shopId: identity.shopId, role: identity.role }, 200);
  } catch {
    return reply({ error: "Service unavailable" }, 503);
  }
}
