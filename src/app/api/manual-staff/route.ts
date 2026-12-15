import { getTenant } from "@/lib/db/session";
import { getPool } from "@/lib/db/pool";
import { normalizeEmail } from "@/lib/identity";
import { isInvitationOriginAllowed } from "@/lib/invitation-origin";
import { parseManualStaff, isRosterId } from "@/lib/manual-staff";

const headers = { "Cache-Control": "no-store" };
type Row = { id: string; full_name: string; email: string };
const serialize = (row: Row) => ({
  id: row.id, fullName: row.full_name, email: row.email, role: "staff" as const, manual: true as const,
});

export async function GET() {
  const ctx = await getTenant();
  if (!ctx) return Response.json({ error: "Unauthorized" }, { status: 401, headers });
  if (ctx.role !== "madam") return Response.json({ error: "Owner access required" }, { status: 403, headers });
  try {
    const { rows } = await getPool().query<Row>(
      "select id, full_name, email from private.manual_staff_roster where shop_id=$1 order by created_at, id",
      [ctx.shopId]
    );
    return Response.json(rows.map(serialize), { headers });
  } catch (error) {
    console.error("[manual-staff/list]", error);
    return Response.json({ error: "Unable to load manual staff." }, { status: 500, headers });
  }
}

export async function POST(req: Request) {
  if (!isInvitationOriginAllowed(req)) return Response.json({ error: "Invalid origin" }, { status: 403, headers });
  const ctx = await getTenant();
  if (!ctx) return Response.json({ error: "Unauthorized" }, { status: 401, headers });
  if (ctx.role !== "madam") return Response.json({ error: "Owner access required" }, { status: 403, headers });
  const entry = parseManualStaff(await req.json().catch(() => null));
  if (!entry) return Response.json({ error: "Enter a full name and valid existing account email." }, { status: 400, headers });

  // Exact normalized email only; never expose or edit the other studio's profile,
  // role, credentials, shop, or permissions. The returned ID belongs to this
  // private roster entry, not to the original account.
  try {
    const { rows } = await getPool().query<Row>(
      `insert into private.manual_staff_roster(shop_id, account_id, added_by, full_name, email)
       select $1, p.id, $2, $3, $4 from public.profiles p
       where p.email_key=$5 and p.is_active=true and p.shop_id<>$1
         and not exists (
           select 1 from public.studio_memberships m
           where m.user_id=p.id and m.shop_id=$1 and m.status='active'
         )
       on conflict (shop_id, account_id) do nothing
       returning id, full_name, email`,
      [ctx.shopId, ctx.userId, entry.fullName, entry.email, normalizeEmail(entry.email)]
    );
    if (!rows.length) return Response.json({
      error: "No eligible existing account found, or this person is already on your team.",
    }, { status: 409, headers });
    return Response.json(serialize(rows[0]), { status: 201, headers });
  } catch (error) {
    console.error("[manual-staff/create]", error);
    return Response.json({ error: "Unable to add manual staff." }, { status: 500, headers });
  }
}

export async function DELETE(req: Request) {
  if (!isInvitationOriginAllowed(req)) return Response.json({ error: "Invalid origin" }, { status: 403, headers });
  const ctx = await getTenant();
  if (!ctx) return Response.json({ error: "Unauthorized" }, { status: 401, headers });
  if (ctx.role !== "madam") return Response.json({ error: "Owner access required" }, { status: 403, headers });
  const id = new URL(req.url).searchParams.get("id");
  if (!isRosterId(id)) return Response.json({ error: "Invalid roster entry." }, { status: 400, headers });
  try {
    const { rowCount } = await getPool().query(
      "delete from private.manual_staff_roster where id=$1 and shop_id=$2",
      [id, ctx.shopId]
    );
    if (!rowCount) return Response.json({ error: "Roster entry not found." }, { status: 404, headers });
    return Response.json({ ok: true }, { headers });
  } catch (error) {
    console.error("[manual-staff/remove]", error);
    return Response.json({ error: "Unable to remove manual staff." }, { status: 500, headers });
  }
}
