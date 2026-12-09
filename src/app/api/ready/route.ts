import { getPool } from "@/lib/db/pool";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

let pending: Promise<boolean> | undefined;
let cached: { ok: boolean; until: number } | undefined;

async function probe(): Promise<boolean> {
  try {
    // Use a typed query and keep the underlying operation coalesced.
    await getPool().query("SELECT 1");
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
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      const completed = await Promise.race([
        pending.then(() => true),
        new Promise<boolean>((resolve) => { timer = setTimeout(() => resolve(false), 3000); }),
      ]);
      if (!completed) {
        return Response.json({ ok: false }, {
          status: 503,
          headers: { "Cache-Control": "no-store" },
        });
      }
    } finally {
      if (timer !== undefined) clearTimeout(timer);
    }
  }
  const ok = cached?.ok === true;
  return Response.json({ ok }, {
    status: ok ? 200 : 503,
    headers: { "Cache-Control": "no-store" },
  });
}
