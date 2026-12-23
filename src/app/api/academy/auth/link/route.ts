import { publicRedirect } from "@/lib/public-links";
import { NextResponse } from "next/server";
import { safeNext, startSession, verifyLinkToken } from "@/lib/academy/auth";

export async function GET(req: Request) {
  const url = new URL(req.url);
  const learnerId = await verifyLinkToken(url.searchParams.get("t") ?? "");
  const dest = publicRedirect(req, learnerId ? safeNext(url.searchParams.get("next")) : "/academy/sign-in?expired=1", "/academy/me");
  if (learnerId) await startSession(learnerId);
  const response = NextResponse.redirect(dest);
  response.headers.set("Cache-Control", "no-store");
  response.headers.set("Referrer-Policy", "no-referrer");
  return response;
}
