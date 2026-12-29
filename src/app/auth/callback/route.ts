import { NextResponse, type NextRequest } from "next/server";
import { createRequestClient } from "@/lib/db/requestClient";
import { publicRedirect } from "@/lib/public-links";
import { confirmationHeaders, confirmationPage, sameOriginConfirmation, validEmailToken } from "@/lib/email-confirmation";

function redirectTo(request: Request, path: string, status: 303 | 307) {
  const response = NextResponse.redirect(publicRedirect(request, path), status);
  for (const [key, value] of Object.entries(confirmationHeaders)) response.headers.set(key, value);
  return response;
}

// The emailed link is a single-use credential. Link scanners or previews are
// allowed to GET it, but only the recipient's explicit form submission redeems.
export async function GET(request: NextRequest) {
  const url = new URL(request.url);
  const code = url.searchParams.get("code") ?? "";
  if (!validEmailToken(code)) return redirectTo(request, "/reset-password?error=invalid_link", 307);
  return confirmationPage({
    title: "Confirm password recovery",
    description: "Continue only if you requested a password reset. You will choose your new password on the next screen.",
    action: "/auth/callback",
    fields: { code },
    button: "Continue to reset password",
    cancelPath: "/forgot-password",
    cancelLabel: "Request a new reset link",
  });
}

export async function POST(request: NextRequest) {
  if (!sameOriginConfirmation(request)) return new Response("Open the recovery link from your email and try again.", { status: 403, headers: confirmationHeaders });
  const data = await request.formData().catch(() => null);
  const code = data?.get("code");
  if (typeof code !== "string" || !validEmailToken(code)) return redirectTo(request, "/reset-password?error=invalid_link", 303);
  const db = await createRequestClient();
  const { error } = await db.auth.exchangeCodeForSession(code);
  return redirectTo(request, error ? "/reset-password?error=invalid_link" : "/reset-password", 303);
}
