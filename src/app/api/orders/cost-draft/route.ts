import { requireAccess } from "@/lib/role-access.guard";
import { parseCostDraftWrite, readCostDraft, writeCostDraft } from "@/lib/order-cost-draft-sync";

const json = (body: unknown, status = 200) => Response.json(body, { status, headers: { "Cache-Control": "private, no-store" } });
async function owner() {
  const access = await requireAccess("orders", "edit");
  if (!access.ctx) return { error: json({ error: "Studio access required." }, access.error.status) } as const;
  if (access.ctx.role !== "madam") return { error: json({ error: "Studio owner access required." }, 403) } as const;
  return { ctx: access.ctx } as const;
}

export async function GET() {
  const auth = await owner();
  if (!auth.ctx) return auth.error;
  try {
    const { db, shopId, userId } = auth.ctx;
    return json({ studioId: shopId, draft: await readCostDraft(db.run.bind(db), shopId, userId) });
  } catch {
    return json({ error: "Costing draft sync is unavailable." }, 503);
  }
}

export async function PUT(request: Request) {
  const auth = await owner();
  if (!auth.ctx) return auth.error;
  if (!/^application\/json(?:\s*;|$)/i.test(request.headers.get("content-type") ?? "")) return json({ error: "JSON required." }, 415);
  const body = await request.json().catch(() => null);
  const draft = parseCostDraftWrite(body);
  if (!draft) return json({ error: "A valid numeric costing draft and revision are required." }, 400);
  const { db, shopId, userId } = auth.ctx;
  if (draft.studioId !== shopId) return json({ error: "The active studio changed. Reopen the draft in the correct studio." }, 409);
  try {
    const saved = await writeCostDraft(db.run.bind(db), shopId, userId, draft);
    return saved
      ? json({ studioId: shopId, ...saved })
      : json({ error: "A different device changed this draft. Reload it before trying again." }, 409);
  } catch {
    return json({ error: "Costing draft sync is unavailable." }, 503);
  }
}
