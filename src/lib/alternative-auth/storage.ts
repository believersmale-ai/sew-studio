import { createHash, randomBytes } from "node:crypto";
import type { PoolClient } from "pg";
import { AuthApi, SESSION_COOKIE } from "@/lib/db/auth";
import { getPool } from "@/lib/db/pool";
import { getTenant } from "@/lib/db/session";
import { studioSessionNotIdle } from "@/lib/db/studio-session-idle";
import { cookies } from "next/headers";
import {activeStudioFactor} from "../studio-mfa.server";

export const BINDER_COOKIE = "__Host-sew_alt_intent";
export const sha = (value: string) => createHash("sha256").update(value).digest("hex");
export const token = () => randomBytes(32).toString("base64url");
export const handle = (userId: string) => Buffer.from(sha("sewsiness-studio-passkey:" + userId), "hex");
export const cookieOptions = { httpOnly: true, secure: true, sameSite: "lax" as const, path: "/" };
const TOKEN = /^[A-Za-z0-9_-]{43}$/;
export type Kind = "google-login" | "google-link" | "google-register" | "passkey-login" | "passkey-enroll";
type Proof = { user_id: string; credential_version: string; session_hash: string };
export type Intent = {
  kind: Kind; challenge: string; verifier: string | null;
  user_id: string | null; credential_version: string | null; session_hash: string | null;
};

export async function inTransaction<T>(fn: (db: PoolClient) => Promise<T>): Promise<T> {
  const db = await getPool().connect();
  try {
    await db.query("begin");
    const result = await fn(db);
    await db.query("commit");
    return result;
  } catch (e) {
    await db.query("rollback").catch(() => {});
    throw e;
  } finally { db.release(); }
}

export async function reserveAttempt(request: Request) {
  const ip = (request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || request.headers.get("x-real-ip") || "unknown").slice(0, 128);
  const { rowCount } = await getPool().query(
    `insert into private.login_attempts(key,failures,reset_at)
     values ($1,1,now()+interval '15 minutes')
     on conflict(key) do update set
      failures=case when private.login_attempts.reset_at<=now() then 1 else private.login_attempts.failures+1 end,
      reset_at=case when private.login_attempts.reset_at<=now() then now()+interval '15 minutes' else private.login_attempts.reset_at end
     where private.login_attempts.reset_at<=now() or private.login_attempts.failures<30 returning key`,
    ["studio-alt:"+sha(ip)]);
  return rowCount === 1;
}

// Same lock order as password change/recovery. Alternate sign-in must never
// bypass suspension, forced password replacement, or deactivation.
export async function lockAccount(db: PoolClient, userId: string) {
  const u = await db.query("select email from auth.users where id=$1 and not studio_activation_pending and (banned_until is null or banned_until<=now()) for update", [userId]);
  if (u.rowCount !== 1) throw new Error("unavailable");
  const c = await db.query("select password_hash from private.credentials where user_id=$1 and must_change_password is false for share", [userId]);
  if (c.rowCount !== 1) throw new Error("unavailable");
  const eligible = await db.query(
    `select 1 from public.profiles p join public.shops sh on sh.id=p.shop_id
     join public.studio_memberships m on m.user_id=p.id and m.shop_id=p.shop_id
     where p.id=$1 and p.is_active is true and sh.suspended_at is null
       and m.status='active' and m.role=p.role and p.role in ('madam','staff','trainer','trainee')
       and not exists(select 1 from public.system_admins where id=p.id)
       and not exists(select 1 from public.freelancer_profiles where id=p.id)`, [userId]);
  if (eligible.rowCount !== 1) throw new Error("unavailable");
  return { email: String(u.rows[0].email), version: sha(c.rows[0].password_hash) };
}

export async function requireProof(db: PoolClient, proof: Proof) {
  const account = await lockAccount(db, proof.user_id);
  if (account.version !== proof.credential_version) throw new Error("unavailable");
  const s = await db.query(
    `select 1 from private.sessions s where user_id=$1 and token_hash=$2
      and expires_at>now() and ${studioSessionNotIdle("s")}`,
    [proof.user_id, proof.session_hash]);
  if (!s.rowCount) throw new Error("unavailable");
  return account;
}
export async function passwordProof(request: Request, password: unknown): Promise<Proof> {
  if (typeof password !== "string" || !password || password.length > 1024) throw new Error("unavailable");
  const tenant = await getTenant();
  const store = await cookies();
  const session = store.get(SESSION_COOKIE)?.value;
  if (!tenant || !session) throw new Error("unavailable");
  let hash: string | undefined;
  const ip = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || request.headers.get("x-real-ip") || undefined;
  const auth = new AuthApi(null, {verifyOnly:true, ip, onVerifiedCredential: value => {hash=value;}});
  const result = await auth.signInWithPassword({email:tenant.email,password});
  if (result.error || result.data.user?.id !== tenant.userId || !hash) throw new Error("unavailable");
  const proof = {user_id:tenant.userId, credential_version:sha(hash), session_hash:sha(session)};
  await inTransaction(db=>requireProof(db,proof));
  return proof;
}

export async function startIntent(kind: Kind, challenge: string, verifier: string | null, proof?: Proof) {
  const state = token(), binder = token();
  await inTransaction(async db=>{
    if (proof) await requireProof(db, proof);
    await db.query("delete from private.studio_auth_intents where expires_at<=now()");
    await db.query(
      `insert into private.studio_auth_intents(state_hash,binder_hash,kind,challenge,verifier,user_id,credential_version,session_hash,expires_at)
       values ($1,$2,$3,$4,$5,$6,$7,$8,now()+interval '5 minutes')`,
      [sha(state),sha(binder),kind,challenge,verifier,proof?.user_id??null,proof?.credential_version??null,proof?.session_hash??null]);
  });
  (await cookies()).set(BINDER_COOKIE,binder,{...cookieOptions,maxAge:300});
  return state;
}

export async function consumeIntent(state: unknown, allowed: Kind[]): Promise<Intent> {
  const store = await cookies();
  const binder = store.get(BINDER_COOKIE)?.value;
  if (typeof state !== "string" || !TOKEN.test(state) || !binder || !TOKEN.test(binder)) throw new Error("unavailable");
  const { rows } = await getPool().query(
    `delete from private.studio_auth_intents where state_hash=$1 and binder_hash=$2 and kind=any($3::text[])
          and expires_at>now() returning kind,challenge,verifier,user_id,credential_version,session_hash`,
    [sha(state),sha(binder),allowed]);
  if (rows.length !== 1) throw new Error("unavailable");
  // Only the matching browser can consume a fresh intent. Do not allow retries
  // after any provider response (including invalid signatures).
  store.set(BINDER_COOKIE,"",{...cookieOptions,maxAge:0});
  const intent: Intent = rows[0];
  if (intent.user_id) {
    const session=store.get(SESSION_COOKIE)?.value;
    if (!session || sha(session)!==intent.session_hash) throw new Error("unavailable");
  }
  return intent;
}

export function intentProof(intent: Intent): Proof {
  if (!intent.user_id || !intent.credential_version || !intent.session_hash) throw new Error("unavailable");
  return {user_id:intent.user_id,credential_version:intent.credential_version,session_hash:intent.session_hash};
}

export async function newSession(db: PoolClient, userId: string) {
  // Called only inside the same transaction after account and provider proof
  // are verified while holding the account lock. Uses existing session system.
  const value = token();
  const factor=await activeStudioFactor(db,userId);
  await db.query("insert into private.sessions(token_hash,user_id,expires_at,studio_mfa_pending,studio_mfa_version) values($1,$2,now()+case when $3 then interval '5 minutes' else interval '1 day' end,$3,$4)",[sha(value),userId,!!factor,factor?.version??null]);
  return {token:value,pending:!!factor};
}
export async function writeSession(value: string) {
  (await cookies()).set(SESSION_COOKIE,value,cookieOptions);
  getPool().query("delete from private.sessions where expires_at<now()").catch(()=>{});
}
