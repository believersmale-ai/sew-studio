const decimal = /^(?:\d{1,12}(?:\.\d{0,4})?|\.\d{1,4})$/;
const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const isDecimal = (v: unknown): v is string => typeof v === "string" && (v === "" || (v.length <= 17 && !/\s/.test(v) && decimal.test(v)));
const record = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);

export function parseCostDraftWrite(body: unknown) {
  if (!record(body) || Object.keys(body).length !== 3 || typeof body.studioId !== "string" || !uuid.test(body.studioId) ||
      !(body.revision === null || (typeof body.revision === "string" && uuid.test(body.revision)))) return null;
  const v = body.fields;
  if (v === null && body.revision !== null) return { studioId: body.studioId, revision: body.revision, fields: null };
  if (!record(v) || Object.keys(v).length !== 6 || typeof v.currency !== "string" || v.currency.length !== 3 || !/^[A-Z]{3}$/.test(v.currency) ||
      !isDecimal(v.fabric) || !isDecimal(v.labour) || !isDecimal(v.other) ||
      !(v.markup === null || isDecimal(v.markup)) || !(v.manualPrice === null || isDecimal(v.manualPrice))) return null;
  const {currency, fabric, labour, other, markup, manualPrice} = v;
  return { studioId: body.studioId, revision: body.revision, fields: {currency, fabric, labour, other, markup, manualPrice} };
}

type Run = (sql: string, args: unknown[]) => Promise<Record<string, unknown>[]>;
export async function readCostDraft(run: Run, studio: string, owner: string) {
  const [row] = await run(
    "select revision, fields, updated_at as \"updatedAt\" from public.order_cost_sync_drafts where shop_id = $1 and owner_id = $2",
    [studio, owner],
  );
  return row ?? null;
}

export async function writeCostDraft(run: Run, studio: string, owner: string, draft: NonNullable<ReturnType<typeof parseCostDraftWrite>>) {
  const args = [studio, owner];
  if (draft.fields === null) {
    const rows = await run("delete from public.order_cost_sync_drafts where shop_id = $1 and owner_id = $2 and revision = $3 returning revision", [...args, draft.revision]);
    return rows.length ? { draft: null } : null;
  }
  const cols = ' returning revision, fields, updated_at as "updatedAt"';
  const rows = draft.revision === null
    ? await run("insert into public.order_cost_sync_drafts (shop_id, owner_id, fields) values ($1, $2, $3::jsonb) on conflict (shop_id, owner_id) do nothing" + cols, [...args, JSON.stringify(draft.fields)])
    : await run("update public.order_cost_sync_drafts set fields = $3::jsonb, revision = gen_random_uuid(), updated_at = now() where shop_id = $1 and owner_id = $2 and revision = $4" + cols, [...args, JSON.stringify(draft.fields), draft.revision]);
  return rows.length ? { draft: rows[0] } : null;
}
