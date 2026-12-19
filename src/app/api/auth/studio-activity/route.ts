import { createRequestClient } from "@/lib/db/requestClient";

const headers = { "Cache-Control": "no-store" };

export async function POST(request: Request) {
  // A third-party page cannot add this header without an allowed CORS preflight.
  const activity = request.headers.get("X-Sewsiness-Studio");
  if (activity !== "start" && activity !== "interaction") {
    return new Response(null, { status: 403, headers });
  }
  try {
    const db = await createRequestClient();
    const active = await db.auth.markStudioActivity(activity === "interaction");
    return new Response(null, { status: active ? 204 : 401, headers });
  } catch {
    return new Response(null, { status: 503, headers });
  }
}
