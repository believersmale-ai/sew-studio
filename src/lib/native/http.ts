const allowed = new Set(["capacitor://localhost", "https://localhost"]);
export function nativeHeaders(request: Request): Headers {
  const headers = new Headers({"Cache-Control":"no-store","Vary":"Origin"});
  const origin = request.headers.get("origin");
  if (origin && allowed.has(origin)) headers.set("Access-Control-Allow-Origin",origin);
  return headers;
}
export function nativeOriginAllowed(request: Request): boolean {
  const origin = request.headers.get("origin");
  return origin === null || allowed.has(origin);
}
export function nativePreflight(request: Request): Response {
  const headers = nativeHeaders(request);
  if (process.env.SEW_NATIVE_AUTH_ENABLED !== "1") return new Response(null,{status:404,headers});
  if (!nativeOriginAllowed(request)) return new Response(null,{status:403,headers});
  headers.set("Access-Control-Allow-Methods","POST, OPTIONS");
  headers.set("Access-Control-Allow-Headers","Content-Type, Authorization");
  return new Response(null,{status:204,headers});
}
