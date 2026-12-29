import { hash } from "@node-rs/argon2";
import { getTenant } from "@/lib/db/session";
import { getPool } from "@/lib/db/pool";
import { generateTempPassword } from "@/lib/security";
import { isInvitationOriginAllowed } from "@/lib/invitation-origin";
import { canResetTeamCredential } from "@/lib/team-password-reset";

export const dynamic = "force-dynamic";
const headers = { "Cache-Control": "private, no-store" };
const uuid = (value: unknown): value is string => typeof value === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
const reply = (body: object, status: number) => Response.json(body, { status, headers });

/** Owner-assisted credential recovery, not a paid-plan business mutation. */
export async function POST(req: Request) {
  if (!isInvitationOriginAllowed(req) || req.headers.get("sec-fetch-site") === "cross-site" || !req.headers.get("content-type")?.startsWith("application/json")) {
    return reply({ error: "Invalid request origin." }, 403);
  }
  const ctx = await getTenant();
  if (!ctx) return reply({ error: "Sign in again." }, 401);
  if (ctx.role !== "madam") return reply({ error: "Only the studio owner can reset a team member's password." }, 403);
  const body = await req.json().catch(() => null);
  const memberId = body?.memberId;
  if (!uuid(memberId) || memberId === ctx.userId) return reply({ error: "Select an eligible team member." }, 400);

  const temporaryPassword = generateTempPassword(14);
  const passwordHash = await hash(temporaryPassword);
  const client = await getPool().connect();
  try {
    await client.query("begin");
    // Recheck the owner's live membership, even if it changed after getTenant().
    const owner = await client.query(
      `select p.id from public.profiles p
        join public.studio_memberships m on m.user_id=p.id and m.shop_id=p.shop_id
        join public.shops s on s.id=p.shop_id
        join auth.users u on u.id=p.id
        where p.id=$1 and p.shop_id=$2 and p.role='madam' and p.is_active
          and m.role='madam' and m.status='active' and s.suspended_at is null
          and (u.banned_until is null or u.banned_until<=now())
        for share of p,m,s,u`, [ctx.userId, ctx.shopId]
    );
    if (!owner.rowCount) {
      await client.query("rollback");
      return reply({ error: "Owner access is no longer available." }, 403);
    }
    // Restrict by the primary profile and membership, never a manual roster ID.
    // Lock the auth user (also referenced by memberships) and the target rows.
    const { rows } = await client.query(
      `select p.id,p.role,m.role as membership_role,u.email
        from public.profiles p
        join public.studio_memberships m on m.user_id=p.id and m.shop_id=p.shop_id
        join auth.users u on u.id=p.id
        where p.id=$1 and p.shop_id=$2 and p.is_active
          and p.role in ('staff','trainer','trainee') and m.status='active' and m.role=p.role
          and (u.banned_until is null or u.banned_until<=now())
        for update of p,m,u`, [memberId,ctx.shopId]
    );
    const target = rows[0];
    if (!target) {
      await client.query("rollback");
      return reply({ error: "Eligible studio team member not found." }, 404);
    }
    // Lock existing links; owners must never reset an independent/shared account.
    await client.query("select id from public.studio_memberships where user_id=$1 for update", [memberId]);
    await client.query("select id from private.manual_staff_roster where account_id=$1 for update", [memberId]);
    await client.query("select id from private.studio_invitations where user_id=$1 for update", [memberId]);
    const { rows: checks } = await client.query(
      `select
        (exists(select 1 from public.studio_memberships where user_id=$1 and shop_id<>$2 and status='active')
          or exists(select 1 from private.manual_staff_roster where account_id=$1 and shop_id<>$2 and removed_at is null)
          or exists(select 1 from private.studio_invitations where user_id=$1 and shop_id<>$2 and status in ('pending','accepted_pending_activation') and expires_at>now())) as shared,
        (exists(select 1 from public.system_admins where id=$1)
          or exists(select 1 from public.freelancer_profiles where id=$1)) as protected_identity`, [memberId,ctx.shopId]
    );
    const credential = await client.query("select user_id from private.credentials where user_id=$1 for update", [memberId]);
    if (!canResetTeamCredential({
      active: true, sameStudio: true, role: target.role, membershipRole: target.membership_role,
      shared: checks[0].shared, protectedIdentity: checks[0].protected_identity, hasCredential: !!credential.rowCount,
    })) {
      await client.query("rollback");
      return reply({ error: "This account cannot be reset by the studio owner. If it is shared or independently managed, ask the member to use Forgot password or contact support." }, 403);
    }
    await client.query("update private.credentials set password_hash=$2,must_change_password=true,updated_at=now() where user_id=$1", [memberId,passwordHash]);
    // The existing credential trigger revokes native sessions. Revoke browser sessions
    // and unspent password recovery links in the same transaction.
    await client.query("delete from private.sessions where user_id=$1", [memberId]);
    await client.query("update private.password_resets set used_at=now() where user_id=$1 and used_at is null", [memberId]);
    await client.query("insert into private.studio_member_password_resets(shop_id,actor_id,member_id) values($1,$2,$3)", [ctx.shopId,ctx.userId,memberId]);
    await client.query("commit");
    return reply({ email: target.email, temporaryPassword }, 200);
  } catch {
    await client.query("rollback").catch(() => {});
    // Never log the temporary password, hash, or database parameter values.
    console.error("[team-password-reset] transaction failed");
    return reply({ error: "Unable to reset the password. Please try again." }, 500);
  } finally { client.release(); }
}
