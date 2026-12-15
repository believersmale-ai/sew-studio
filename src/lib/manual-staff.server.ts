import { getPool } from "./db/pool";
import { normalizeEmail } from "./identity";
import type { ManualStaff } from "./manual-staff";

type Row = { id: string; full_name: string; email: string };
const serialize = (row: Row): ManualStaff => ({
  id: row.id, fullName: row.full_name, email: row.email, role: "staff", manual: true,
});

// Call only with the authenticated studio owner's server-resolved shop.
export async function listManualStaff(shopId: string): Promise<ManualStaff[]> {
  const { rows } = await getPool().query<Row>(
    "select id, full_name, email from private.manual_staff_roster where shop_id=$1 order by created_at, id",
    [shopId]
  );
  return rows.map(serialize);
}

export async function addManualStaff(shopId: string, addedBy: string, entry: {fullName:string;email:string}): Promise<ManualStaff | null> {
  // Exact normalized email only. Never edit or return the other studio's
  // account, role, credentials or permissions; the returned ID is a roster ID.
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
    [shopId, addedBy, entry.fullName, entry.email, normalizeEmail(entry.email)]
  );
  return rows[0] ? serialize(rows[0]) : null;
}

export async function removeManualStaff(shopId: string, id: string): Promise<boolean> {
  const { rowCount } = await getPool().query(
    "delete from private.manual_staff_roster where id=$1 and shop_id=$2", [id, shopId]
  );
  return !!rowCount;
}
