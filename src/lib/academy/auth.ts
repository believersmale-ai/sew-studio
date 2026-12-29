// Sign-in for Academy learners: an email code (or link), no password to forget.
// Public learners use email codes; studio learners use their existing authenticated account.
import { createHash, randomBytes, randomInt, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import { getPool } from "@/lib/db/pool";
import { sendEmail } from "@/lib/mailer";
import { getAppBaseUrl } from "@/lib/website-content.server";
import { getTenant, type TenantContext } from "@/lib/db/session";
import { studioCourseCatalogueAvailable } from "./studio-catalogue-access";

export const LEARNER_COOKIE = "sew_learner";
const SESSION_DAYS = 60;
const CODE_MINUTES = 15;
const sha = (v: string) => createHash("sha256").update(v).digest("hex");

export type Learner = { id: string; email: string; fullName: string; authKind: "email" | "studio" };

export const isEmail = (v: string) => v.length <= 254 && /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]{2,}$/.test(v);

type LearnerRow = { id: string; email: string; full_name: string };

function seen(row: LearnerRow, authKind: Learner["authKind"]): Learner {
  void getPool().query(`update public.academy_learners set last_seen_at = now() where id = $1 and (last_seen_at is null or last_seen_at < now() - interval '1 hour')`, [row.id]).catch(() => undefined);
  return { id: row.id, email: row.email, fullName: row.full_name, authKind };
}

/** A verified public email session is separate from an authenticated studio user.
 * In particular, studio email addresses are not proof of ownership of an
 * email-only learner, or of an admitted applicant's private materials. */
export async function getVerifiedEmailLearner(): Promise<Learner | null> {
  try {
    const token = (await cookies()).get(LEARNER_COOKIE)?.value;
    if (!token || token.length < 20 || token.length > 200) return null;
    const { rows } = await getPool().query(
      `select l.id, l.email, l.full_name from public.academy_learner_sessions s
         join public.academy_learners l on l.id = s.learner_id
        where s.token_hash = $1 and s.expires_at > now() and l.auth_kind = 'email'`, [sha(token)]);
    if (!rows[0]) return null;
    return seen(rows[0], "email");
  } catch { return null; }
}

/** A studio session is rechecked on every learning and media API request.
 * The public email cookie never grants or selects a studio learner identity. */
export async function getLearner(studio?: TenantContext | null): Promise<Learner | null> {
  const tenant = studio === undefined ? await getTenant() : studio;
  if (!tenant) return getVerifiedEmailLearner();
  // Published online learning is free; the studio's role and platform switches
  // still govern its learning catalogue. This never enables apprenticeships.
  if (!(await studioCourseCatalogueAvailable(tenant.role, "curriculum")) &&
      !(await studioCourseCatalogueAvailable(tenant.role, "webinars"))) return null;

  const pool = getPool();
  const existing = await pool.query<LearnerRow>(
    "select id, email, full_name from public.academy_learners where studio_user_id=$1 and auth_kind='studio'", [tenant.userId]);
  if (existing.rows[0]?.email === tenant.email) return seen(existing.rows[0], "studio");

  // Atomic upsert handles simultaneous requests and never looks up by email.
  // Only data from the server-verified profile is used. Preserve a learner's
  // chosen display name and learning history if the profile email changes.
  const { rows } = await pool.query<LearnerRow>(
    `insert into public.academy_learners (studio_user_id, auth_kind, email, full_name, last_seen_at)
      select p.id, 'studio', p.email, p.full_name, now() from public.profiles p
       where p.id = $1 and p.shop_id = $2 and p.is_active = true
      on conflict (studio_user_id) do update set email = excluded.email, last_seen_at = now()
      returning id, email, full_name`, [tenant.userId, tenant.shopId]);
  if (!rows[0]) return null;
  return { id: rows[0].id, email: rows[0].email, fullName: rows[0].full_name, authKind: "studio" };
}

export async function startSession(learnerId: string) {
  const token = randomBytes(32).toString("base64url");
  const result = await getPool().query(
    `insert into public.academy_learner_sessions (token_hash, learner_id, expires_at)
     select $1, l.id, now() + ($3 || ' days')::interval from public.academy_learners l
     where l.id = $2 and l.auth_kind = 'email'`,
    [sha(token), learnerId, String(SESSION_DAYS)]);
  if (!result.rowCount) throw new Error("Email sign-in is unavailable for this learner.");
  (await cookies()).set(LEARNER_COOKIE, token, { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", maxAge: SESSION_DAYS * 86400 });
}

export async function endSession() {
  const jar = await cookies();
  const token = jar.get(LEARNER_COOKIE)?.value;
  if (token) await getPool().query("delete from public.academy_learner_sessions where token_hash = $1", [sha(token)]).catch(() => undefined);
  jar.delete(LEARNER_COOKIE);
}

/** Creates the learner if new, then emails a 6-digit code and a one-tap link. */
export async function requestSignIn(email: string, name: string, next: string) {
  const pool = getPool();
  const fallback = email.split("@")[0].replace(/[._-]+/g, " ").trim().slice(0, 120) || "Learner";
  const { rows } = await pool.query(
    `insert into public.academy_learners (email, full_name) values ($1, $2)
       on conflict (lower(email)) where auth_kind = 'email' do update set email = public.academy_learners.email
     returning id, full_name`, [email, name || fallback]);
  const learner = rows[0];
  const code = String(randomInt(0, 1_000_000)).padStart(6, "0");
  const token = randomBytes(32).toString("base64url");
  await pool.query("delete from public.academy_auth_codes where learner_id = $1 and used_at is null", [learner.id]);
  await pool.query(
    `insert into public.academy_auth_codes (learner_id, code_hash, token_hash, expires_at) values ($1, $2, $3, now() + ($4 || ' minutes')::interval)`,
    [learner.id, sha(`${learner.id}:${code}`), sha(token), String(CODE_MINUTES)]);
  const base = await getAppBaseUrl();
  const link = `${base}/api/academy/auth/link?t=${token}&next=${encodeURIComponent(safeNext(next))}`;
  return await sendEmail({
    to: email, type: "academy-sign-in", subject: `Your Sewsiness Academy code: ${code}`,
    body: `Hello ${learner.full_name},\n\nYour sign-in code is ${code}. It works for ${CODE_MINUTES} minutes.\n\nOr open this link on the same device: ${link}\n\nIf you did not ask for this, you can ignore this email.\n\nThe Sewsiness team`,
  }).catch(() => false);
}

/** Only same-site paths are allowed as a return address. */
export function safeNext(next: unknown): string {
  return typeof next === "string" && /^\/(?!\/)[\w\-./?=&%#]*$/.test(next) && next.length < 300 ? next : "/academy/me";
}

export async function verifyCode(email: string, code: string): Promise<string | null> {
  const pool = getPool();
  const { rows } = await pool.query(
    `select c.id, c.learner_id, c.code_hash, c.attempts from public.academy_auth_codes c
       join public.academy_learners l on l.id = c.learner_id
      where lower(l.email) = lower($1) and l.auth_kind = 'email' and c.used_at is null and c.expires_at > now()
      order by c.created_at desc limit 1`, [email]);
  const row = rows[0];
  if (!row || row.attempts >= 5) return null;
  const a = Buffer.from(sha(`${row.learner_id}:${code}`)), b = Buffer.from(row.code_hash);
  if (a.length !== b.length || !timingSafeEqual(a, b)) {
    await pool.query("update public.academy_auth_codes set attempts = attempts + 1 where id = $1 and used_at is null and expires_at > now() and attempts < 5", [row.id]);
    return null;
  }
  const claimed = await pool.query(
    "update public.academy_auth_codes set used_at = now() where id = $1 and used_at is null and expires_at > now() and attempts < 5 returning learner_id", [row.id]);
  return claimed.rows[0]?.learner_id ?? null;
}

export async function verifyLinkToken(token: string): Promise<string | null> {
  if (token.length < 20 || token.length > 100) return null;
  const { rows } = await getPool().query(
    `update public.academy_auth_codes c set used_at = now() from public.academy_learners l
      where c.learner_id = l.id and l.auth_kind = 'email' and c.token_hash = $1 and c.used_at is null and c.expires_at > now() returning c.learner_id`, [sha(token)]);
  return rows[0]?.learner_id ?? null;
}
