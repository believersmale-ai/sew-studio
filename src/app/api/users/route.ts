import { profileReferences } from "@/lib/reference-ids.server";
import { studioAcademyAccess } from "@/lib/academy/studio-access";
import {effectiveMemberLimit} from "@/lib/member-limits.server";
import { studioDataAccess } from "@/lib/studio-data-access";
import { getTenant } from "@/lib/db/session";
import { serializeUser } from "@/lib/db/serializers";
import { createAdminClient } from "@/lib/db/adminClient";
import { getPool } from "@/lib/db/pool";
import type { PoolClient } from "pg";
import { findIdentityConflict, identityErrorMessage, isPlausiblePhone, MESSAGES } from "@/lib/identity";
import { getPlanEntitlements } from "@/lib/plans";
import { MIN_PASSWORD_LENGTH, PASSWORD_TOO_SHORT, generateTempPassword } from "@/lib/security";
import { validateMemberIdentity } from "@/lib/trainee-registration";
import { validateRegistration, validateTrainingSchedule } from "@/lib/trainee-registration-details";
import { cleanImageRef } from "@/lib/image-ref";
import { isInvitationOriginAllowed } from "@/lib/invitation-origin";

export async function GET() {
  try {
    const ctx = await getTenant();
    if (!ctx) return Response.json({ error: "Unauthorized" }, { status: 401 });

    // RLS already scopes this to ctx.shopId — the explicit .eq is defense
    // in depth, matching the app's existing convention of never relying on
    // a single layer for tenant isolation.
    const policy=await studioDataAccess(ctx);
    if(!policy) return Response.json({error:"Unauthorized"},{status:401});
    const columns = policy.access("team").view ? "id, email, full_name, role, gender, phone, avatar_url, shop_id, mentor_id, training_duration_weeks, training_started_at, program_id, can_access_orders, can_access_board, can_manage_freelancers, created_at, updated_at" : "id,full_name,role,avatar_url,mentor_id,training_duration_weeks,training_started_at,program_id";
    // Only current active profiles. Do not silently fall back to showing
    // removed accounts if an actual database error occurs.
    const { data: users, error } = await ctx.db.from("profiles").select(columns)
      .eq("shop_id", ctx.shopId).eq("is_active", true)
      .order("created_at", { ascending: true });
    if (error || !users) throw error ?? new Error("Could not load team");

    const refs = ctx.role === "madam" && policy.access("team").view
      ? await profileReferences(ctx.shopId, users.map(u => u.id))
      : new Map<string, string>();
    return Response.json(users.map(user => ({ ...serializeUser(user), referenceId: refs.get(user.id) ?? null })), { headers: { "Cache-Control": "private, no-store" } });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Unknown error";
    return Response.json({ error: msg }, { status: 500 });
  }
}

// Invite a new studio member (staff / trainer / trainee / madam). Creates
// their sign-in (admin API — this is an admin action on someone
// else's behalf, not a self-signup) then their profile.
export async function POST(req: Request) {
  const admin = createAdminClient();
  let createdAuthUserId: string | null = null;

  try {
    const ctx = await getTenant();
    if (!ctx) return Response.json({ error: "Unauthorized" }, { status: 401 });
    if (ctx.role !== "madam" && ctx.role !== "trainer") {
      return Response.json(
        { error: "Only the studio owner or a trainer can add members." },
        { status: 403 }
      );
    }

    const { rows: planRows } = await getPool().query(
      `select s.plan, s.trial_ends_at,
              ((select count(*) from public.profiles p where p.shop_id=s.id and p.is_active=true) + (select count(*) from private.manual_staff_roster r where r.shop_id=s.id and r.removed_at is null))::int as member_count
         from public.shops s
        where s.id = $1`,
      [ctx.shopId]
    );
    const shopPlan = planRows[0];
    if (!shopPlan) return Response.json({ error: "Studio not found." }, { status: 404 });
    const entitlements = {...getPlanEntitlements(shopPlan.plan, shopPlan.trial_ends_at),maxMembers:await effectiveMemberLimit(ctx.shopId)};
    if (entitlements.maxMembers !== null && shopPlan.member_count >= entitlements.maxMembers) {
      return Response.json(
        {
          error: `Your ${entitlements.plan} plan includes up to ${entitlements.maxMembers} studio members. Contact support to increase capacity.`,
        },
        { status: 403 }
      );
    }

    const body = await req.json().catch(() => null);
    if (!body || typeof body !== "object" || Array.isArray(body)) {
      return Response.json({ error: "A valid member request is required." }, { status: 400 });
    }
    const { fullName, email, role, gender, phone, password, mentorId } = body || {};
    const invalidIdentity = validateMemberIdentity(fullName, email);
    if (invalidIdentity) return Response.json({ error: invalidIdentity }, { status: 400 });
    const name = String(fullName).trim();
    const validRoles = ["madam", "staff", "trainer", "trainee"];
    let finalRole = validRoles.includes(role) ? role : "staff";
    if (ctx.role === "trainer") {
      // Trainers may only add trainees — not staff, trainers, or owners.
      finalRole = "trainee";
    }
    const emailNorm = String(email).toLowerCase().trim();

    const isTrainee = finalRole === "trainee";
    // Extended registration is optional for existing callers, but every supplied
    // field is checked before an account or related record can be created.
    const registration = isTrainee && body.registration !== undefined ? validateRegistration(body.registration) : null;
    if (registration && (!isInvitationOriginAllowed(req) || req.headers.get("sec-fetch-site")==="cross-site" || !req.headers.get("content-type")?.startsWith("application/json"))) return Response.json({error:"Invalid request origin."},{status:403});
    if (registration?.error) return Response.json({error:registration.error},{status:400});
    const schedule = validateTrainingSchedule(isTrainee ? body.trainingStartedAt : null, isTrainee ? body.trainingDurationWeeks : null);
    if (schedule.error) return Response.json({error:schedule.error},{status:400});
    const programId = isTrainee && body.programId ? body.programId : null;
    if (programId && !(await studioAcademyAccess(ctx,true))) return Response.json({error:"Academy access is required to enrol a trainee in a programme."},{status:403});
    if (programId && (typeof programId !== "string" || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(programId))) return Response.json({error:"Choose a valid training programme."},{status:400});
    const avatar = isTrainee && body.avatarUrl ? cleanImageRef(body.avatarUrl) : null;
    if (avatar === undefined) return Response.json({error:"Choose a valid profile picture."},{status:400});
    const ordersAccess = isTrainee && ctx.role === "madam" && body.canAccessOrders === true;
    const boardAccess = isTrainee && ctx.role === "madam" && body.canAccessBoard === true;

    if (phone && !isPlausiblePhone(phone)) {
      return Response.json({ error: MESSAGES.badPhone }, { status: 400 });
    }
    // No shared fallback password: if the owner doesn't type one, generate a
    // unique random temporary password and show it to them once.
    const providedPassword = typeof password === "string" && password ? password : null;
    const memberPassword = providedPassword ?? generateTempPassword();
    if (memberPassword.length < MIN_PASSWORD_LENGTH) {
      return Response.json({ error: PASSWORD_TOO_SHORT }, { status: 400 });
    }
    // One account per email (Gmail aliases included) and per phone number.
    const conflict = await findIdentityConflict(admin, { email: emailNorm, phone });
    if (conflict) {
      return Response.json({
        error: conflict.field === "email"
          ? finalRole === "trainee" ? "This email already belongs to an existing Sewsiness account. Check your trainee roster first. Cross-studio trainee access is not yet enabled; do not create a duplicate account or reset their password." : "This email already has a Sewsiness account. Studio owners can use Team → Add existing account to link them as staff or trainer without an invitation. They can manage assigned tasks using Other studios with their existing account. Do not create a second account or change the existing password."
          : conflict.message,
        code: conflict.field === "email" ? "EXISTING_ACCOUNT_MEMBERSHIP_REQUIRED" : "IDENTITY_CONFLICT",
      }, { status: 409 });
    }

    // A mentor can only be assigned when creating a trainee, and must be a
    // trainer/madam in the same shop.
    let finalMentorId: string | null = null;
    if (finalRole === "trainee" && mentorId) {
      const { data: mentor } = await ctx.db
        .from("profiles")
        .select("id")
        .eq("id", String(mentorId))
        .eq("shop_id", ctx.shopId)
        .eq("is_active", true)
        .in("role", ["trainer", "madam"])
        .maybeSingle();
      if (!mentor) return Response.json({ error: "Choose an active trainer or owner from this studio as mentor." }, { status: 400 });
      finalMentorId = String(mentorId);
    }

    const { data: authData, error: authError } = await admin.auth.admin.createUser({
      email: emailNorm,
      password: memberPassword,
      email_confirm: true,
      // Generated (or owner-typed) passwords are temporary: force a change at first sign-in.
      mustChangePassword: true,
      provision: async (client: PoolClient, user) => {
        await client.query("select pg_advisory_xact_lock(hashtext($1))", [ctx.shopId]);
        const { rows: memberRows } = await client.query(
          "select ((select count(*) from public.profiles where shop_id=$1 and is_active=true)+(select count(*) from private.manual_staff_roster where shop_id=$1 and removed_at is null))::int as member_count",
          [ctx.shopId]
        );
        const currentLimit=await effectiveMemberLimit(ctx.shopId,client);
        if (
          currentLimit !== null &&
          memberRows[0].member_count >= currentLimit
        ) {
          throw new Error(
            `PLAN_LIMIT: Your ${entitlements.plan} plan includes up to ${entitlements.maxMembers} studio members. Upgrade to add more.`
          );
        }
        if (programId) {
          const program = await client.query("select id from public.training_programs p where id=$1 and shop_id=$2 and withdrawn_at is null and exists(select 1 from public.competency_units u where u.program_id=p.id and u.shop_id=p.shop_id) for share", [programId,ctx.shopId]);
          if (!program.rowCount) throw new Error("REGISTRATION: Choose a studio apprenticeship with at least one competency unit.");
        }
        if (finalMentorId) {
          const mentor = await client.query("select id from public.profiles where id=$1 and shop_id=$2 and is_active and role in ('madam','trainer') for share",[finalMentorId,ctx.shopId]);
          if (!mentor.rowCount) throw new Error("REGISTRATION: Choose an active mentor from this studio.");
        }
        const result = await client.query(
          `insert into public.profiles
            (id, shop_id, full_name, email, role, gender, phone, mentor_id, avatar_url, program_id, training_duration_weeks, training_started_at, can_access_orders, can_access_board)
           values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)
           returning *`,
          [
            user.id,
            ctx.shopId,
            name,
            emailNorm,
            finalRole,
            gender || null,
            phone ? String(phone).trim().slice(0, 40) : null,
            finalMentorId,
            avatar,
            programId,
            schedule.durationWeeks ?? null,
            schedule.startDate ?? null,
            ordersAccess,
            boardAccess,
          ]
        );
        if (registration?.details) {
          await client.query("insert into private.trainee_registration_details(trainee_id,shop_id,details) values($1,$2,$3::jsonb)",[user.id,ctx.shopId,JSON.stringify(registration.details)]);
        }
        return result.rows[0];
      },
    });
    if (authError || !authData.user) {
      if (authError?.message.startsWith("PLAN_LIMIT:")) {
        return Response.json({ error: authError.message.slice("PLAN_LIMIT:".length).trim() }, { status: 403 });
      }
      if (authError?.message.startsWith("REGISTRATION:")) return Response.json({error:authError.message.slice("REGISTRATION:".length).trim()},{status:400});
      const message = authError?.message ?? "";
      if (message.toLowerCase().includes("already")) {
        return Response.json(
          { error: "A member with that email already exists." },
          { status: 409 }
        );
      }
      throw authError ?? new Error("Could not create the member's account.");
    }
    createdAuthUserId = authData.user.id;
    const profile = authData.provisioned;
    if (!profile) throw new Error("Account was created without a member profile.");

    return Response.json({
      ...serializeUser(profile),
      // Returned once, only when the server generated it.
      ...(providedPassword ? {} : { temporaryPassword: memberPassword }),
    },{headers:{"Cache-Control":"private, no-store"}});
  } catch (err) {
    if (createdAuthUserId) {
      const { error: cleanupError } = await admin.auth.admin.deleteUser(createdAuthUserId);
      if (cleanupError) console.error("[users/create] auth cleanup failed", cleanupError);
    }
    const friendly = identityErrorMessage(err);
    if (friendly) return Response.json({ error: friendly }, { status: 409 });
    const msg = err instanceof Error ? err.message : "Unknown error";
    return Response.json({ error: msg }, { status: 500 });
  }
}

