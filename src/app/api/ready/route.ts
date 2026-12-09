import { getPool } from "@/lib/db/pool";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

let pending: Promise<boolean> | undefined;
let cached: { ok: boolean; until: number } | undefined;

async function probe(): Promise<boolean> {
  try {
    await getPool().query({ text: "SELECT 1", query_timeout: 3000 });
    return true;
  } catch {
    return false;
  }
}

export async function GET() {
  if (!cached || cached.until <= Date.now()) {
    if (!pending) {
      pending = probe().then((ok) => {
        cached = { ok, until: Date.now() + 5000 };
        return ok;
      }).finally(() => { pending = undefined; });
    }
    await pending;
  }
  const ok = cached?.ok === true;
  return Response.json({ ok }, {
    status: ok ? 200 : 503,
    headers: { "Cache-Control": "no-store" },
  });
}
