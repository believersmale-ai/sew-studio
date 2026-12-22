import { NextResponse, type NextRequest } from "next/server";
import { createRequestClient } from "@/lib/db/requestClient";

const publicHosts = new Set(["sewsiness.com", "www.sewsiness.com"]);

function callbackOrigin(request: NextRequest, url: URL): string {
  // Railway may expose an internal localhost:8080 request URL to Next.js.
  // Accept only our known public hostnames, never arbitrary forwarded hosts.
  for (const value of [request.headers.get("x-forwarded-host"), request.headers.get("host"), url.host]) {
    const host = value?.split(",")[0].trim().toLowerCase();
    if (host && publicHosts.has(host)) return "https://" + host;
  }
  if (process.env.NODE_ENV !== "production" && ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname)) {
    return url.origin;
  }
  return "https://www.sewsiness.com";
}

function redirectTo(destination: URL) {
  const response = NextResponse.redirect(destination);
  response.headers.set("Cache-Control", "no-store");
  response.headers.set("Referrer-Policy", "no-referrer");
  return response;
}

export async function GET(request: NextRequest) {
  const url = new URL(request.url);
  const origin = callbackOrigin(request, url);
  const next = url.searchParams.get("next") || "/";
  let destination = new URL("/", origin);
  if (next.startsWith("/") && !next.startsWith("//")) {
    try {
      const candidate = new URL(next, origin);
      if (candidate.origin === origin) destination = candidate;
    } catch { /* use the same-origin home page */ }
  }
  const code = url.searchParams.get("code");

  if (code) {
    const db = await createRequestClient();
    const { error } = await db.auth.exchangeCodeForSession(code);
    if (!error) return redirectTo(destination);
  }

  return redirectTo(new URL("/reset-password?error=invalid_link", origin));
}
