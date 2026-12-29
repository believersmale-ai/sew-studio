import { publicRedirect, requestPublicOrigin } from "@/lib/public-links";
import { NextResponse } from "next/server";
import { safeNext, startSession, verifyLinkToken } from "@/lib/academy/auth";

const headers = {
  "Cache-Control": "no-store",
  "Referrer-Policy": "no-referrer",
  "X-Robots-Tag": "noindex, nofollow",
  "X-Frame-Options": "DENY",
  "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'",
};
const tokenValid = (token: string) => /^[A-Za-z0-9_-]{43}$/.test(token);
const escape = (value: string) => value.replace(/[&<>"']/g, ch => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[ch]!);

function redirect(req: Request, path: string, status: 303 | 307) {
  const response = NextResponse.redirect(publicRedirect(req, path, "/academy/me"), status);
  for (const [key, value] of Object.entries(headers)) response.headers.set(key, value);
  return response;
}

// Email scanners and link previews issue GET/HEAD requests. Never consume a
// credential or start a session until the learner explicitly submits the form.
export async function GET(req: Request) {
  const url = new URL(req.url);
  const token = url.searchParams.get("t") ?? "";
  if (!tokenValid(token)) return redirect(req, "/academy/sign-in?expired=1", 307);
  const next = safeNext(url.searchParams.get("next"));
  return new Response(`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Confirm Academy sign-in | Sewsiness</title><style>
  *{box-sizing:border-box}body{margin:0;min-height:100vh;display:grid;place-items:center;padding:24px;background:#f8f3f4;color:#35121d;font:16px system-ui,sans-serif}main{background:white;border:1px solid #e6d6d8;border-radius:20px;padding:32px;max-width:420px;width:100%;box-shadow:0 18px 50px #35121d0c}h1{font-size:26px;margin:12px 0}p{line-height:1.6;color:#6f565d}.brand{font-weight:700;color:#800020}button{width:100%;min-height:48px;border:0;border-radius:9px;background:#800020;color:white;font:600 16px system-ui;cursor:pointer}button:focus-visible{outline:3px solid #b68c3e;outline-offset:3px}a{display:block;text-align:center;color:#800020;margin-top:18px;padding:10px}</style></head><body><main><span class="brand">Sewsiness Academy</span><h1>Confirm your sign-in</h1><p>Continue only if you requested this sign-in email. You can also return to the Academy and enter the six-digit code instead.</p><form method="post" action="/api/academy/auth/link"><input type="hidden" name="t" value="${escape(token)}"><input type="hidden" name="next" value="${escape(next)}"><button type="submit">Continue to Academy</button></form><a href="/academy/sign-in">Use a code instead</a></main></body></html>`, { headers: { ...headers, "Content-Type": "text/html; charset=utf-8" } });
}

export async function POST(req: Request) {
  // Same-site form submission only; prevent cross-site login CSRF.
  const origin = req.headers.get("origin");
  // Referrer-Policy: no-referrer yields Origin: null on ordinary form posts
  // in Chromium. Fetch Metadata still proves the form was same-origin.
  const sameOrigin = origin === requestPublicOrigin(req) ||
    ((!origin || origin === "null") && req.headers.get("sec-fetch-site") === "same-origin");
  if (!sameOrigin) {
    return new Response("Open the sign-in link from your email and try again.", { status: 403, headers });
  }
  const form = await req.formData().catch(() => null);
  const token = form?.get("t");
  if (typeof token !== "string" || !tokenValid(token)) return redirect(req, "/academy/sign-in?expired=1", 303);
  const learnerId = await verifyLinkToken(token);
  if (!learnerId) return redirect(req, "/academy/sign-in?expired=1", 303);
  await startSession(learnerId);
  return redirect(req, safeNext(form?.get("next")), 303);
}
