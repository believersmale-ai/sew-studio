import { requestPublicOrigin } from "@/lib/public-links";

export const confirmationHeaders = {
  "Cache-Control": "no-store",
  "Referrer-Policy": "no-referrer",
  "X-Robots-Tag": "noindex, nofollow",
  "X-Frame-Options": "DENY",
  "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'",
};
export const validEmailToken = (token: string) => /^[A-Za-z0-9_-]{43}$/.test(token);
const escape = (s: string) => s.replace(/[&<>"']/g, ch => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[ch]!);

export function sameOriginConfirmation(req: Request): boolean {
  const origin = req.headers.get("origin");
  return origin === requestPublicOrigin(req) ||
    ((!origin || origin === "null") && req.headers.get("sec-fetch-site") === "same-origin");
}

export function confirmationPage(options: { title: string; description: string; action: string; fields: Record<string,string>; button: string; cancelPath: string; cancelLabel: string }) {
  return new Response(`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${escape(options.title)} | Sewsiness</title><style>*{box-sizing:border-box}body{margin:0;min-height:100vh;display:grid;place-items:center;padding:24px;background:#f8f3f4;color:#35121d;font:16px system-ui,sans-serif}main{background:white;border:1px solid #e6d6d8;border-radius:20px;padding:32px;max-width:420px;width:100%;box-shadow:0 18px 50px #35121d0c}h1{font-size:26px;margin:12px 0}p{line-height:1.6;color:#6f565d}.brand{font-weight:700;color:#800020}button{width:100%;min-height:48px;border:0;border-radius:9px;background:#800020;color:white;font:600 16px system-ui;cursor:pointer}button:focus-visible{outline:3px solid #b68c3e;outline-offset:3px}a{display:block;text-align:center;color:#800020;margin-top:18px;padding:10px}</style></head><body><main><span class="brand">Sewsiness</span><h1>${escape(options.title)}</h1><p>${escape(options.description)}</p><form method="post" action="${escape(options.action)}">${Object.entries(options.fields).map(([name,value])=>`<input type="hidden" name="${escape(name)}" value="${escape(value)}">`).join("")}<button type="submit">${escape(options.button)}</button></form><a href="${escape(options.cancelPath)}">${escape(options.cancelLabel)}</a></main></body></html>`, { headers: { ...confirmationHeaders, "Content-Type": "text/html; charset=utf-8" } });
}
