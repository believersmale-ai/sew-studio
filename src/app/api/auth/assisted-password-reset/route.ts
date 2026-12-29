import { redeemPlatformStudioRecovery, recoveryToken } from "@/lib/db/platform-studio-recovery";
import { isInvitationOriginAllowed } from "@/lib/invitation-origin";

const reply = (body: object, status = 200) => Response.json(body, { status, headers: { "Cache-Control": "no-store" } });

export async function POST(req: Request) {
  if (!isInvitationOriginAllowed(req) || req.headers.get("sec-fetch-site") === "cross-site" || !/^application\/json(?:\s*;|$)/i.test(req.headers.get("content-type") ?? "")) return reply({ error: "Invalid request origin." }, 403);
  const body = await req.json().catch(() => null);
  const invalid = () => reply({ error: "This link is invalid or expired. Request a new link." }, 400);
  if (!recoveryToken(body?.code)) return invalid();
  const password = body?.password;
  if (typeof password !== "string" || password.length < 8 || password.length > 1024) return reply({ error: "Use a password with 8 to 1024 characters." }, 400);
  try {
    return await redeemPlatformStudioRecovery(body.code, password) ? reply({ ok: true }) : invalid();
  } catch {
    console.error("[platform-studio-recovery] redeem could not complete");
    return reply({ error: "Could not update your password. Request a new link." }, 503);
  }
}
