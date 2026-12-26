import { getSystemAdminSession } from "@/lib/db/session";
import { getPool } from "@/lib/db/pool";
import { createAdminClient } from "@/lib/db/adminClient";
import { effectiveMemberLimit } from "@/lib/member-limits.server";
import { getPlanEntitlements } from "@/lib/plans";
import { findIdentityConflict, identityErrorMessage } from "@/lib/identity";
import { validateMemberIdentity } from "@/lib/trainee-registration";
import { generateTempPassword } from "@/lib/security";
import { audit } from "@/lib/admin-team";
import type { PoolClient } from "pg";

export const dynamic = "force-dynamic";
const headers = { "Cache-Control": "private, no-store" };
const uuid = (v: unknown): v is string => typeof v === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);
const academyEnabled = "coalesce(s.academy_enabled, exists(select 1 from public.profiles p where p.shop_id=s.id and p.role in ('trainer','trainee') and p.is_active=true))";
type Studio = { id: string; name: string; plan: string; trial_ends_at: string | null; subscription_ends_at: string | null; academy_paid_until: string | null; academy_enabled: boolean; suspended_at: string | null };
const canTrain = (s: Studio | undefined) => !!s && !s.suspended_at && s.academy_enabled && getPlanEntitlements(s.plan, s.trial_ends_at, new Date(), s.academy_paid_until, s.subscription_ends_at).canWrite("curriculum");
const studioColumns = `s.id,s.name,s.plan,s.trial_ends_at,s.subscription_ends_at,s.academy_paid_until,s.suspended_at,${academyEnabled} as academy_enabled`;

// Main administrators only; trainers use ordinary studio identities, not system_admins.
export async function GET(req: Request) {
  const session = await getSystemAdminSession();
  if (!session?.isSuper) return Response.json({ error: "Main administrator access required." }, { status: 403, headers });
  const shopId = new URL(req.url).searchParams.get("shopId");
  const pool = getPool();
  if (shopId !== null) {
    if (!uuid(shopId)) return Response.json({ error: "Invalid studio." }, { status: 400, headers });
    const { rows: shops } = await pool.query<Studio>(`select ${studioColumns} from public.shops s where s.id=$1`, [shopId]);
    if (!canTrain(shops[0])) return Response.json({ error: "Studio Academy access is not active." }, { status: 403, headers });
    const { rows: trainers } = await pool.query(
      `select p.id,p.full_name as "fullName",p.email,p.is_active as "active"
        from public.profiles p join public.studio_memberships m on m.user_id=p.id and m.shop_id=p.shop_id
        where p.shop_id=$1 and p.role='trainer' and m.role='trainer' and m.status='active' and p.is_active=true
        order by p.full_name`, [shopId]
    );
    return Response.json({ trainers }, { headers });
  }
  const { rows } = await pool.query<Studio>(`select ${studioColumns} from public.shops s where s.suspended_at is null and ${academyEnabled} order by s.name`);
  return Response.json({ studios: rows.filter(canTrain).map(({ id, name }) => ({ id, name })) }, { headers });
}

export async function POST(req: Request) {
  const session = await getSystemAdminSession();
  if (!session?.isSuper) return Response.json({ error: "Main administrator access required." }, { status: 403, headers });
  if (req.headers.get("sec-fetch-site") === "cross-site" || !req.headers.get("content-type")?.startsWith("application/json")) return Response.json({ error: "Invalid request." }, { status: 400, headers });
  const body = await req.json().catch(() => null);
  if (!body || typeof body !== "object" || !uuid(body.shopId)) return Response.json({ error: "Select an active Academy studio." }, { status: 400, headers });
  const invalid = validateMemberIdentity(body.fullName, body.email);
  if (invalid) return Response.json({ error: invalid }, { status: 400, headers });
  const shopId = body.shopId;
  const fullName = String(body.fullName).trim(), email = String(body.email).trim().toLowerCase();
  const admin = createAdminClient();
  const password = generateTempPassword(14);
  try {
    const conflict = await findIdentityConflict(admin, { email });
    if (conflict) return Response.json({ error: "This email already has an account. Ask the studio owner to add the existing member from Team." }, { status: 409, headers });
    const { data, error } = await admin.auth.admin.createUser({
      email, password, email_confirm: true, mustChangePassword: true,
      provision: async (client: PoolClient, user) => {
        // Same per-studio lock and effective limit used by ordinary member creation.
        await client.query("select pg_advisory_xact_lock(hashtext($1))", [shopId]);
        const { rows: shops } = await client.query<Studio>(`select ${studioColumns} from public.shops s where s.id=$1 for update of s`, [shopId]);
        if (!canTrain(shops[0])) throw new Error("ACADEMY_UNAVAILABLE");
        const { rows } = await client.query(`select ((select count(*) from public.profiles where shop_id=$1 and is_active=true)+(select count(*) from private.manual_staff_roster where shop_id=$1 and removed_at is null))::int as member_count`, [shopId]);
        const limit = await effectiveMemberLimit(shopId, client);
        if (limit !== null && rows[0].member_count >= limit) throw new Error("ACADEMY_MEMBER_LIMIT");
        // The legacy-profile membership sync trigger provisions the active studio membership.
        const profile = await client.query(`insert into public.profiles(id,shop_id,full_name,email,role) values($1,$2,$3,$4,'trainer') returning id`, [user.id, shopId, fullName, email]);
        const membership = await client.query("select 1 from public.studio_memberships where user_id=$1 and shop_id=$2 and role='trainer' and status='active'", [user.id, shopId]);
        if (!membership.rowCount) throw new Error("ACADEMY_MEMBERSHIP_FAILED");
        return profile.rows[0];
      },
    });
    if (error || !data.user) {
      const message = error?.message || "";
      if (message.includes("ACADEMY_UNAVAILABLE")) return Response.json({ error: "Studio Academy access is not active." }, { status: 403, headers });
      if (message.includes("ACADEMY_MEMBER_LIMIT")) return Response.json({ error: "This studio has reached its member limit." }, { status: 403, headers });
      if (/already|email_taken|duplicate/i.test(message)) return Response.json({ error: "This email already has an account. Use the studio's existing-account workflow." }, { status: 409, headers });
      throw error ?? new Error("Trainer account was not created.");
    }
    await audit(session.adminId, "academy.trainer.created", { shopId, userId: data.user.id, email });
    return Response.json({ id: data.user.id, email, temporaryPassword: password }, { status: 201, headers });
  } catch (error) {
    const friendly = identityErrorMessage(error, email);
    if (friendly) return Response.json({ error: friendly }, { status: 409, headers });
    console.error("[academy-staff/trainers] create failed", error);
    return Response.json({ error: "Unable to create the trainer account." }, { status: 500, headers });
  }
}
