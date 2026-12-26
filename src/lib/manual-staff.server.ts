import { getPool } from "./db/pool";
import { normalizeEmail } from "./identity";
import { effectiveMemberLimit } from "./member-limits.server";

import type { ManualStaff, ManualStaffInput, ManualStaffRole } from "./manual-staff";

export class ManualStaffCapacityError extends Error {}

type Row = { id: string; full_name: string; email: string; role: ManualStaffRole };
const serialize = (row: Row): ManualStaff => ({
  id: row.id, fullName: row.full_name, email: row.email, role: row.role, manual: true,
});

// Call only with the authenticated studio owner's server-resolved shop.
export async function listManualStaff(shopId: string): Promise<ManualStaff[]> {
  const { rows } = await getPool().query<Row>(
    "select id, full_name, email, role from private.manual_staff_roster where shop_id=$1 and removed_at is null order by created_at, id",
    [shopId]
  );
  return rows.map(serialize);
}

export async function addManualStaff(shopId: string, addedBy: string, entry: ManualStaffInput): Promise<ManualStaff | null> {
  // Exact normalized email only. Never edit or return the other studio's
  // account, role, credentials or permissions; the returned ID is a roster ID.
  const client=await getPool().connect();
  try {
    await client.query("begin");
    await client.query("select pg_advisory_xact_lock(hashtext($1))",[shopId]);
    const { rows } = await client.query<Row>(
    `insert into private.manual_staff_roster(shop_id, account_id, added_by, full_name, email, role)
     select $1, p.id, $2, $3, $4, $6 from public.profiles p
     join auth.users u on u.id=p.id
     where p.email_key=$5 and p.is_active=true and p.shop_id<>$1
       and (u.banned_until is null or u.banned_until<=now())
       and not exists (
         select 1 from public.studio_memberships m
         where m.user_id=p.id and m.shop_id=$1 and m.status='active'
       )
     -- Only a removed entry can be restored. Add must not overwrite an
     -- active entry's name or role when a request is repeated.
     on conflict (shop_id, account_id) do update set
       full_name=excluded.full_name,email=excluded.email,added_by=excluded.added_by,role=excluded.role,removed_at=null
     where manual_staff_roster.removed_at is not null
     returning id, full_name, email, role`,
    [shopId, addedBy, entry.fullName, entry.email, normalizeEmail(entry.email), entry.role ?? "staff"]
  );
    if(!rows[0]){await client.query("rollback");return null;}
    const limit=await effectiveMemberLimit(shopId,client);
    const {rows:counts}=await client.query(
      "select (select count(*)::int from (select id from public.profiles where shop_id=$1 and is_active=true union select user_id from public.studio_memberships where shop_id=$1 and status='active' union select account_id from private.manual_staff_roster where shop_id=$1 and removed_at is null) seats) as member_count",[shopId]
    );
    if(limit!==null && counts[0].member_count>limit)throw new ManualStaffCapacityError("Your studio has reached its member limit. Contact support to increase capacity.");
    await client.query("commit");
    return serialize(rows[0]);
  }catch(error){await client.query("rollback").catch(()=>{});throw error;}
  finally{client.release();}
}

export async function isActiveManualStaff(shopId: string, id: string): Promise<boolean> {
  const { rowCount } = await getPool().query(
    "select id from private.manual_staff_roster where id=$1 and shop_id=$2 and removed_at is null", [id, shopId]
  );
  return !!rowCount;
}

export async function removeManualStaff(shopId: string, id: string): Promise<boolean> {
  const client = await getPool().connect();
  try {
    await client.query("begin");
    const { rowCount } = await client.query(
      "update private.manual_staff_roster set removed_at=now() where id=$1 and shop_id=$2 and removed_at is null", [id, shopId]
    );
    if (!rowCount) { await client.query("rollback"); return false; }
    // Keep task history and the assignment until the owner reassigns it. Do
    // not turn private work into a public freelance listing when removing staff.
    await client.query("commit");
    return true;
  } catch (error) { await client.query("rollback").catch(()=>{}); throw error; }
  finally { client.release(); }
}
