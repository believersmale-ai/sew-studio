// Links leaving Sewsiness (transactional mail, certificates and authentication)
// must never depend on the reverse proxy's internal URL or editable settings.
export const SEWSINESS_PUBLIC_ORIGIN = "https://www.sewsiness.com";
const PUBLIC_HOSTS = new Set(["sewsiness.com", "www.sewsiness.com"]);
const LOOPBACK_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]"]);

export function isSewsinessPublicUrl(value: string): boolean {
  if (/\s/.test(value) || value.includes("\\")) return false;
  try {
    const u = new URL(value);
    return u.protocol === "https:" && PUBLIC_HOSTS.has(u.hostname) &&
      !u.port && !u.username && !u.password;
  } catch { return false; }
}

/** Keep the browser's verified public host for session cookies after a callback.
 *  Only local development without a public host can redirect to loopback. */
export function requestPublicOrigin(request: Request): string {
  const url = new URL(request.url);
  for (const value of [request.headers.get("x-forwarded-host"), request.headers.get("host"), url.host]) {
    const host = value?.split(",")[0].trim().toLowerCase();
    if (host && PUBLIC_HOSTS.has(host)) return "https://" + host;
  }
  if (process.env.NODE_ENV !== "production" && LOOPBACK_HOSTS.has(url.hostname)) return url.origin;
  return SEWSINESS_PUBLIC_ORIGIN;
}

export function publicRedirect(request: Request, path: string, fallback = "/"): URL {
  const origin = requestPublicOrigin(request);
  if (path.startsWith("/") && !path.startsWith("//")) {
    try {
      const candidate = new URL(path, origin);
      if (candidate.origin === origin) return candidate;
    } catch { /* choose the known same-origin fallback */ }
  }
  return new URL(fallback, origin);
}

/** The same approved meeting providers as the restricted Apps Script gateway.
 *  Never give attendees a local/internal meeting address or invent a replacement. */
export function publicTrainingLink(value: unknown): string | null {
  if (typeof value !== "string" || /\s/.test(value) || value.includes("\\")) return null;
  try {
    const u = new URL(value);
    if (u.protocol !== "https:" || u.username || u.password || u.port) return null;
    if (PUBLIC_HOSTS.has(u.hostname)) return value;
    if (["meet.google.com", "zoom.us", "youtube.com", "www.youtube.com", "youtu.be",
      "teams.microsoft.com", "chat.whatsapp.com"].includes(u.hostname) ||
      /^[a-z0-9-]+\.zoom\.us$/.test(u.hostname)) return value;
  } catch { /* invalid or relative address */ }
  return null;
}

/** Defence in depth before handing any plain-text template to a mail provider.
 *  Training meetings can use the approved external hosts; all login/action
 *  links and branded logo URLs stay on Sewsiness. Never log the href or token. */
export function mailLinksArePublic(type: string, body: string): boolean {
  const links = body.match(/https?:\/\/[^\s<>"']+/gi) ?? [];
  return links.every(value => type === "training-registration"
    ? publicTrainingLink(value) !== null
    : isSewsinessPublicUrl(value));
}
