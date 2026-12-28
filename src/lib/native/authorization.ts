import "server-only";
import { getPool } from "@/lib/db/pool";
import { digestNativeToken } from "./session-token";

// Identity verification only; not an RLS client or permission to access business data.
export async function verifyNativeAccess(authorization: string | null) {
  const match = authorization?.match(/^Bearer (sna_[A-Za-z0-9_-]{43})$/);
  const digest = digestNativeToken(match?.[1], "access");
  if (!digest) return null;
  const { rows } = await getPool().query(
    `select s.id as session_id, s.user_id, s.shop_id, sh.name as shop_name, p.role
       from private.native_device_sessions s
       join public.profiles p on p.id = s.user_id and p.shop_id = s.shop_id
       join public.shops sh on sh.id = s.shop_id
       join public.studio_memberships m on m.user_id = s.user_id and m.shop_id = s.shop_id
       join private.credentials c on c.user_id = s.user_id
       join auth.users u on u.id = s.user_id
      where s.access_digest = $1 and s.revoked_at is null
        and s.access_expires_at > now() and s.refresh_expires_at > now()
        and p.is_active is true and sh.suspended_at is null
        and m.status = 'active' and m.role = p.role
        and p.role in ('madam','staff','trainer','trainee')
        and c.must_change_password is false
        and not u.studio_activation_pending and (u.banned_until is null or u.banned_until <= now())`,
    [digest]
  );
  if (rows.length !== 1) return null;
  const row = rows[0];
  return { sessionId: row.session_id as string, userId: row.user_id as string, shopId: row.shop_id as string, studioName: row.shop_name as string, role: row.role as "madam" | "staff" | "trainer" | "trainee" };
}
