// Never trust arbitrary forwarded host headers for CSRF decisions.
export function isInvitationOriginAllowed(req: Request): boolean {
  const origin = req.headers.get("origin");
  if (!origin || origin === "null") return false;
  const allowed = new Set(["https://sewsiness.com", "https://www.sewsiness.com"]);
  for (const value of [process.env.SEW_APP_URL, process.env.SEW_PUBLIC_URL, process.env.RAILWAY_PUBLIC_DOMAIN ? "https://" + process.env.RAILWAY_PUBLIC_DOMAIN : undefined]) {
    if (!value) continue;
    try { const url = new URL(value); if (url.protocol === "https:") allowed.add(url.origin); } catch { /* invalid configuration */ }
  }
  if (process.env.NODE_ENV !== "production") {
    const url = new URL(req.url);
    if (["localhost", "127.0.0.1", "[::1]"].includes(url.hostname)) allowed.add(url.origin);
  }
  return allowed.has(origin);
}
