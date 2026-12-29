import { createHash, randomBytes } from "node:crypto";
import type { PoolClient } from "pg";
import { getPool } from "@/lib/db/pool";
import { sendEmailDetailed, emailProviderConfigured } from "@/lib/mailer";
import { SEWSINESS_PUBLIC_ORIGIN } from "@/lib/public-links";

const sha = (value: string) => createHash("sha256").update(value).digest("hex");
const token = () => randomBytes(32).toString("base64url");
export const studioActivationEnabled = () => process.env.STUDIO_REGISTRATION_VERIFICATION_ENABLED === "true";
export const registrationMailConfigured = async () => (await emailProviderConfigured()) !== "none";
export const newStudioVerification = token;

export async function reserveStudioActivationRequest(req: Request, kind: "register" | "resend") {
  const ip = (req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || req.headers.get("x-real-ip") || "unknown").slice(0, 128);
  const r = await getPool().query(
    `insert into private.login_attempts(key,failures,reset_at) values ($1,1,now()+interval '1 hour')
     on conflict(key) do update set failures=case when private.login_attempts.reset_at<=now() then 1 else private.login_attempts.failures+1 end,
       reset_at=case when private.login_attempts.reset_at<=now() then now()+interval '1 hour' else private.login_attempts.reset_at end
     where private.login_attempts.reset_at<=now() or private.login_attempts.failures<10 returning key`,
    ["studio-confirmation:"+kind+":"+sha(ip)]);
  return r.rowCount === 1;
}

export async function stageStudioActivation(client: PoolClient, userId: string, email: string, verification: string) {
  await client.query("update auth.users set studio_activation_pending=true where id=$1", [userId]);
  await client.query(
    `insert into private.studio_registration_tokens(user_id,email_hash,token_hash,expires_at)
      values ($1,$2,$3,now()+interval '24 hours')`,
    [userId,sha(email),sha(verification)]);
}

export function studioActivationMail(email: string, verification: string) {
  return {to:email,subject:"Confirm your Sewsiness studio email",type:"studio_registration_verification",
    body:`Confirm your studio email to finish registering. This link works once and expires in 24 hours. You will sign in with the password you chose.\n\n${SEWSINESS_PUBLIC_ORIGIN}/studio/confirm?token=${verification}\n\nIf you did not create this account, ignore this message.`};
}

export async function deliverStudioActivation(email: string, verification: string): Promise<boolean> {
  try { return (await sendEmailDetailed(studioActivationMail(email, verification))).ok; }
  catch { return false; }
}

// Unauthenticated resend has an identical response for nonexistent, active and
// pending accounts. Atomically rotate a pending token with a five-minute
// cooldown and at most four sends per rolling 24-hour window.
export async function resendStudioActivation(email: string) {
  const verification = token();
  const result = await getPool().query(
    `update private.studio_registration_tokens t
       set token_hash=$2, expires_at=now()+interval '24 hours', last_sent_at=now(),
           send_window_started=case when send_window_started<=now()-interval '24 hours' then now() else send_window_started end,
           send_count=case when send_window_started<=now()-interval '24 hours' then 1 else send_count+1 end
       from auth.users u, public.profiles p, public.shops s, public.studio_memberships m
       where t.user_id=u.id and u.studio_activation_pending and lower(u.email)=$1 and t.email_hash=$3
         and t.used_at is null and t.last_sent_at<=now()-interval '5 minutes'
         and (t.send_window_started<=now()-interval '24 hours' or t.send_count<4)
         and (u.banned_until is null or u.banned_until<=now())
         and p.id=u.id and p.role='madam' and p.is_active and s.id=p.shop_id and s.suspended_at is null
         and m.user_id=u.id and m.shop_id=s.id and m.role='madam' and m.status='active'
       returning u.email`,[email,sha(verification),sha(email)]);
  if(result.rowCount===1) await deliverStudioActivation(result.rows[0].email,verification);
}

// A link GET never calls this. POST verifies token, the current owner email,
// membership, active studio and expiry in one locked transaction.
export async function confirmStudioActivation(verification: string): Promise<boolean> {
  const client=await getPool().connect();
  try {
    await client.query("begin");
    const {rows}=await client.query(
      `select t.user_id,t.email_hash,u.email from private.studio_registration_tokens t
        join auth.users u on u.id=t.user_id
        join public.profiles p on p.id=u.id and p.role='madam' and p.is_active
        join public.shops s on s.id=p.shop_id and s.suspended_at is null
        join public.studio_memberships m on m.user_id=u.id and m.shop_id=s.id and m.role='madam' and m.status='active'
       where t.token_hash=$1 and t.used_at is null and t.expires_at>now() and u.studio_activation_pending
         and (u.banned_until is null or u.banned_until<=now())
       for update of t,u for share of p,s,m`,[sha(verification)]);
    const row=rows[0];
    if(!row || row.email_hash!==sha(String(row.email).trim().toLowerCase())) {
      await client.query("rollback"); return false;
    }
    const used=await client.query("update private.studio_registration_tokens set used_at=now() where user_id=$1 and token_hash=$2 and used_at is null and expires_at>now()",[row.user_id,sha(verification)]);
    if(used.rowCount!==1) { await client.query("rollback"); return false; }
    await client.query("update auth.users set studio_activation_pending=false where id=$1 and studio_activation_pending",[row.user_id]);
    await client.query("commit");
    return true;
  } catch {
    await client.query("rollback").catch(()=>{});
    return false;
  } finally {client.release();}
}
