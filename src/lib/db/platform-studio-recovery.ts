import { createHash, randomBytes } from "node:crypto";
import { hash } from "@node-rs/argon2";
import type { PoolClient } from "pg";
import { getPool } from "./pool";
import { sendEmailDetailed } from "../mailer";

const digest = (s: string) => createHash("sha256").update(s).digest("hex");
const normalize = (s: string) => s.trim().toLowerCase();
export const recoveryUuid = (s: unknown): s is string => typeof s === "string" && /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(s);
export const recoveryEmail = (s: unknown): s is string => typeof s === "string" && s.length <= 254 && /^[^\s<>,;@]+@[^\s<>,;@]+\.[^\s<>,;@]+$/.test(s);
export const recoveryToken = (s: unknown): s is string => typeof s === "string" && /^[A-Za-z0-9_-]{43}$/.test(s);
const targetQuery = `select u.id, u.email from auth.users u
  join public.profiles p on p.id=u.id and p.shop_id=$2
  join public.studio_memberships m on m.user_id=u.id and m.shop_id=p.shop_id
  join public.shops s on s.id=p.shop_id
  join private.credentials c on c.user_id=u.id
  where u.id=$1 and p.is_active and m.status='active' and m.role=p.role and s.suspended_at is null
    and u.email is not null and (u.banned_until is null or u.banned_until<=now())
    and not exists(select 1 from public.system_admins where id=u.id)
    and not exists(select 1 from public.freelancer_profiles where id=u.id)
  for update of u for share of p,m,s,c`;

async function audit(client: PoolClient, actor: string, target: string, shop: string, phase: "requested" | "accepted" | "not_confirmed" | "completed") {
  await client.query(
    `insert into public.system_platform_audit_log(admin_id,action,entity,entity_id,details)
      values($1,$2,'studio_account',$3,$4::jsonb)`,
    [actor, "studio.password_recovery." + phase, target, JSON.stringify({ shopId: shop })]
  );
}

export async function issuePlatformStudioRecovery(actor: string, shop: string, target: string, expectedEmail: string) {
  const pool = getPool();
  const token = randomBytes(32).toString("base64url");
  const tokenHash = digest(token);
  let to: string;
  const client = await pool.connect();
  try {
    await client.query("begin");
    await client.query("select pg_advisory_xact_lock(hashtextextended($1,0))", ["platform-studio-recovery:" + actor]);
    const admin = await client.query("select id from public.system_admins where id=$1 and is_super and disabled_at is null for share", [actor]);
    if (!admin.rowCount) { await client.query("rollback"); return "forbidden" as const; }
    const candidate = (await client.query(targetQuery, [target, shop])).rows[0];
    if (!recoveryEmail(candidate?.email) || normalize(candidate.email) !== normalize(expectedEmail)) {
      await client.query("rollback");
      return "ineligible" as const;
    }
    to = candidate.email;
    const limits = (await client.query(`select
      (select count(*) from private.platform_studio_recoveries where actor_id=$1 and created_at>now()-interval '1 hour') >= 12 as actor_limited,
      (select count(*) from private.platform_studio_recoveries where user_id=$2 and created_at>now()-interval '1 hour') >= 3 as target_limited,
      exists(select 1 from private.platform_studio_recoveries where user_id=$2 and created_at>now()-interval '60 seconds') as cooling_down`, [actor, target])).rows[0];
    if (limits.actor_limited || limits.target_limited || limits.cooling_down) { await client.query("rollback"); return "limited" as const; }
    await client.query(`insert into private.platform_studio_recoveries(token_hash,user_id,shop_id,actor_id,email_at_issue,expires_at)
      values($1,$2,$3,$4,$5,now()+interval '30 minutes')`, [tokenHash, target, shop, actor, normalize(to)]);
    await audit(client, actor, target, shop, "requested");
    await client.query("commit");
  } catch (e) {
    await client.query("rollback").catch(() => {});
    throw e;
  } finally { client.release(); }

  let accepted = false;
  try {
    const result = await sendEmailDetailed({
      to,
      subject: "Choose a new Sewsiness password",
      body: "Sewsiness support requested a password reset for your Studio account. To continue, open this single-use link within 30 minutes and choose a new password. Your password will not change until you submit the form.\n\n"
        + "https://www.sewsiness.com/reset-password?assisted=1#code=" + token
        + "\n\nIf you did not request help with your account, ignore this email.",
      type: "platform_studio_recovery",
    });
    accepted = result.ok;
  } catch {
    // Do not expose the provider response or reset link.
  }
  // A delivered mail can race the final response; marking only this unspent
  // challenge invalid never affects the existing credential or other requests.
  const delivery = await pool.connect();
  try {
    await delivery.query("begin");
    if (!accepted) await delivery.query("update private.platform_studio_recoveries set used_at=now() where token_hash=$1 and used_at is null", [tokenHash]);
    await audit(delivery, actor, target, shop, accepted ? "accepted" : "not_confirmed");
    await delivery.query("commit");
  } catch (e) {
    await delivery.query("rollback").catch(() => {});
    throw e;
  } finally { delivery.release(); }
  return accepted ? "accepted" as const : "unconfirmed" as const;
}

export async function redeemPlatformStudioRecovery(token: string, password: string): Promise<boolean> {
  const key = digest(token);
  const client = await getPool().connect();
  try {
    await client.query("begin");
    // Look up without locking, then lock the same auth identity first as the
    // issuance/login/password-change flows. Recheck expiry/use under the lock.
    const candidate = (await client.query(`select user_id,shop_id,actor_id,email_at_issue from private.platform_studio_recoveries
      where token_hash=$1 and used_at is null and expires_at>now()`, [key])).rows[0];
    if (!candidate) { await client.query("rollback"); return false; }
    const target = (await client.query(targetQuery, [candidate.user_id, candidate.shop_id])).rows[0];
    if (!recoveryEmail(target?.email) || normalize(target.email) !== candidate.email_at_issue) { await client.query("rollback"); return false; }
    const consumed = await client.query("update private.platform_studio_recoveries set used_at=now() where token_hash=$1 and used_at is null and expires_at>now() and exists(select 1 from private.credentials c where c.user_id=platform_studio_recoveries.user_id and c.updated_at<=platform_studio_recoveries.created_at) returning user_id", [key]);
    if (!consumed.rowCount) { await client.query("rollback"); return false; }
    const changed = await client.query("update private.credentials set password_hash=$2,must_change_password=false,updated_at=now() where user_id=$1", [candidate.user_id, await hash(password)]);
    if (!changed.rowCount) { await client.query("rollback"); return false; }
    await client.query("delete from private.sessions where user_id=$1", [candidate.user_id]);
    await client.query("update private.password_resets set used_at=now() where user_id=$1 and used_at is null", [candidate.user_id]);
    await client.query("update private.platform_studio_recoveries set used_at=now() where user_id=$1 and used_at is null", [candidate.user_id]);
    await audit(client, candidate.actor_id, candidate.user_id, candidate.shop_id, "completed");
    await client.query("commit");
    return true;
  } catch (e) {
    await client.query("rollback").catch(() => {});
    throw e;
  } finally { client.release(); }
}
