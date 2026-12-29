import { getPool } from "@/lib/db/pool";
import { digestNativeToken, issueNativeToken } from "./session-token";
import {studioNativeFactorGuard} from "../studio-mfa.server";

// Internal only. Callers must verify current account and studio membership
// before issuing credentials or authorizing any protected operation.
export async function revokeNativeSession(sessionId: string, userId: string) {
  await getPool().query(
    "update private.native_device_sessions set revoked_at = coalesce(revoked_at, now()) where id = $1 and user_id = $2",
    [sessionId, userId]
  );
}

export async function rotateNativeRefresh(token: unknown) {
  const digest = digestNativeToken(token, "refresh");
  if (!digest) return null;
  const client = await getPool().connect();
  try {
    await client.query("begin");
    // Serialize rotations and replay checks, including concurrent reuse.
    await client.query("select pg_advisory_xact_lock(hashtextextended($1, 0))", [digest]);
    const used = await client.query("select session_id from private.native_consumed_refresh_tokens where digest = $1", [digest]);
    if (used.rows.length) {
      await client.query("update private.native_device_sessions set revoked_at = coalesce(revoked_at, now()) where id = $1", [used.rows[0].session_id]);
      await client.query("commit");
      return null;
    }
    const found = await client.query(
      `select s.id,s.user_id,s.shop_id,s.refresh_expires_at,
         s.last_user_activity_at > now()-interval '20 minutes 35 seconds' as activity_valid,
         ${studioNativeFactorGuard("s")} as factor_valid
       from private.native_device_sessions s
       where s.refresh_digest=$1 and s.revoked_at is null and s.refresh_expires_at>now() for update`,[digest]);
    const session = found.rows[0];
    if (!session) { await client.query("commit"); return null; }
    if (session.activity_valid !== true || session.factor_valid !== true) {
      await client.query("update private.native_device_sessions set revoked_at=coalesce(revoked_at,now()) where id=$1",[session.id]);
      await client.query("commit"); return null;
    }
    const eligible = await client.query(
      `select p.id from public.profiles p
       join public.shops sh on sh.id=p.shop_id
       join public.studio_memberships m on m.user_id=p.id and m.shop_id=p.shop_id
       join auth.users u on u.id=p.id
       join private.credentials c on c.user_id=p.id
       where p.id=$1 and p.shop_id=$2 and p.is_active is true
       and sh.suspended_at is null and m.status='active' and m.role=p.role
       and p.role in ('madam','staff','trainer','trainee')
       and c.must_change_password is false
       and not u.studio_activation_pending and (u.banned_until is null or u.banned_until<=now())`,
      [session.user_id, session.shop_id]
    );
    if (eligible.rows.length !== 1) {
      await client.query("update private.native_device_sessions set revoked_at=now() where id=$1", [session.id]);
      await client.query("commit");
      return null;
    }
    const now = Date.now();
    const access = issueNativeToken("access", now);
    const refresh = issueNativeToken("refresh", now);
    // Rotation cannot extend the original absolute session lifetime.
    const deadline = new Date(session.refresh_expires_at);
    const accessExpiry = new Date(Math.min(access.expiresAt.getTime(), deadline.getTime()));
    await client.query("insert into private.native_consumed_refresh_tokens(digest, session_id) values ($1, $2)", [digest, session.id]);
    await client.query("update private.native_device_sessions set access_digest = $1, refresh_digest = $2, access_expires_at = $3 where id = $4", [access.digest, refresh.digest, accessExpiry, session.id]);
    await client.query("commit");
    return { sessionId: session.id, userId: session.user_id, shopId: session.shop_id, accessToken: access.token, refreshToken: refresh.token, accessExpiresAt: accessExpiry, refreshExpiresAt: deadline };
  } catch (error) {
    await client.query("rollback").catch(() => {});
    throw error;
  } finally { client.release(); }
}

export async function revokeNativeRefresh(token: unknown) {
  const digest = digestNativeToken(token, "refresh");
  if (!digest) return false;
  const client = await getPool().connect();
  try {
    await client.query("begin");
    await client.query("select pg_advisory_xact_lock(hashtextextended($1, 0))", [digest]);
    await client.query(
      `update private.native_device_sessions set revoked_at=coalesce(revoked_at,now())
       where refresh_digest=$1 or id in
       (select session_id from private.native_consumed_refresh_tokens where digest=$1)`, [digest]);
    await client.query("commit");
    return true;
  } catch(error) {
    await client.query("rollback").catch(()=>{});
    throw error;
  } finally { client.release(); }
}
