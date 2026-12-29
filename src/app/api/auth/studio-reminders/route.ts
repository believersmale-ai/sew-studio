import { getPool } from "@/lib/db/pool";
import { getTenant } from "@/lib/db/session";
import { digestPreference } from "@/lib/studio-daily-digest";

const available = () => process.env.SEWSINESS_DAILY_DIGEST_ENABLED === "true";
const result = (body: object, status = 200) =>
  Response.json(body, { status, headers: { "Cache-Control": "no-store" } });

export async function GET() {
  const tenant = await getTenant();
  if (!tenant || tenant.role !== "madam") return result({}, 404);
  try {
    const enabled = await digestPreference(getPool(), tenant.shopId, tenant.userId);
    return result({ enabled, available: available() });
  } catch {
    return result({ error: "Reminders are unavailable" }, 503);
  }
}
export async function PUT(request: Request) {
  if (!/^application\/json(?:;|$)/i.test(request.headers.get("content-type") || "") ||
      request.headers.get("sec-fetch-site") === "cross-site") {
    return result({ error: "Expected a same-site JSON request" }, 415);
  }
  const tenant = await getTenant();
  if (!tenant || tenant.role !== "madam") return result({}, 404);
  const data = await request.json().catch(() => null);
  if (!data || typeof data.enabled !== "boolean") return result({ error: "Provide an enabled preference" }, 400);
  if (data.enabled && !available()) return result({ error: "Daily reminders are not available yet" }, 409);
  try {
    const enabled = await digestPreference(getPool(), tenant.shopId, tenant.userId, data.enabled);
    if (enabled !== data.enabled) return result({ error: "This studio doesn't have an eligible owner email for reminders" }, 409);
    return result({ enabled, available: available() });
  } catch {
    return result({ error: "Could not save reminders" }, 503);
  }
}
