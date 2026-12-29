import { getSystemAdminSession } from "@/lib/db/session";
import { issuePlatformStudioRecovery, recoveryEmail, recoveryUuid } from "@/lib/db/platform-studio-recovery";
import { isInvitationOriginAllowed } from "@/lib/invitation-origin";

const reply = (body: object, status = 200) => Response.json(body, { status, headers: { "Cache-Control": "private, no-store" } });

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!isInvitationOriginAllowed(req) || req.headers.get("sec-fetch-site") === "cross-site" || !/^application\/json(?:\s*;|$)/i.test(req.headers.get("content-type") ?? "")) return reply({ error: "Invalid request origin." }, 403);
  const admin = await getSystemAdminSession();
  if (!admin) return reply({ error: "Sign in again." }, 401);
  if (!admin.isSuper) return reply({ error: "Main administrator access required." }, 403);
  const { id } = await params;
  const body = await req.json().catch(() => null);
  if (!recoveryUuid(id) || !recoveryUuid(body?.memberId) || !recoveryEmail(body?.expectedEmail)) return reply({ error: "Select the account and confirm its registered email." }, 400);
  try {
    const result = await issuePlatformStudioRecovery(admin.adminId, id, body.memberId, body.expectedEmail);
    if (result === "accepted") return reply({ ok: true });
    if (result === "forbidden") return reply({ error: "Main administrator access required." }, 403);
    if (result === "ineligible") return reply({ error: "That account or registered email is no longer eligible. Refresh details before trying again." }, 409);
    if (result === "limited") return reply({ error: "Too many recovery requests. Wait before trying again." }, 429);
    return reply({ error: "Email delivery was not confirmed. The password has not been changed." }, 502);
  } catch {
    console.error("[platform-studio-recovery] request could not complete");
    return reply({ error: "Could not confirm the request. Check the account and mail settings before retrying." }, 503);
  }
}
