export const dynamic = "force-dynamic";

const origins = new Set(["capacitor://localhost", "https://localhost"]);
export function GET(request: Request) {
  const origin = request.headers.get("origin");
  const headers = new Headers({ "Cache-Control": "no-store", "Vary": "Origin" });
  if (origin && !origins.has(origin)) {
    return Response.json({ ok: false }, { status: 403, headers });
  }
  if (origin) headers.set("Access-Control-Allow-Origin", origin);
  return Response.json({ ok: true, service: "sewsiness-native", version: 1 }, { headers });
}
