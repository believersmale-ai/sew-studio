import { studioReferences, profileReferences } from "@/lib/reference-ids.server";
import { privateResponseHeaders } from "@/lib/private-response";
import { NextResponse } from "next/server";
import { getPool } from "@/lib/db/pool";
import { getTenant } from "@/lib/db/session";

async function needsPasswordChange(userId: string): Promise<boolean> {
  try {
    const { rows } = await getPool().query(
      "select must_change_password from private.credentials where user_id = $1",
      [userId]
    );
    return rows[0]?.must_change_password === true;
  } catch {
    return false; // column missing until migration 021 is applied
  }
}

export async function GET() {
  try {
    const ctx = await getTenant();
    if (!ctx) return NextResponse.json({ user: null }, { status: 200 });

    const { data: profile } = await ctx.db
      .from("profiles")
      .select(
        "id, email, full_name, role, gender, phone, avatar_url, shop_id, can_access_orders, can_access_board, can_manage_freelancers, certification, years_experience, country, shop:shops(id, name, slug, currency, plan, trial_started_at, trial_ends_at)"
      )
      .eq("id", ctx.userId)
      .maybeSingle();
    if (!profile) return NextResponse.json({ user: null }, { status: 200 });

    const [mustChangePassword, studioIds, userIds] = await Promise.all([
      needsPasswordChange(profile.id), studioReferences([ctx.shopId]), profileReferences(ctx.shopId, [profile.id]),
    ]);
    return NextResponse.json({
      user: {
        id: profile.id,
        referenceId: userIds.get(profile.id) ?? null,
        studioReferenceId: studioIds.get(ctx.shopId) ?? null,
        email: profile.email,
        fullName: profile.full_name,
        role: profile.role,
        gender: profile.gender,
        phone: profile.phone,
        avatarUrl: profile.avatar_url,
        certification: profile.certification,
        yearsExperience: profile.years_experience,
        country: profile.country,
        shopId: profile.shop_id,
        shop: profile.shop,
        canAccessOrders: profile.can_access_orders,
        canAccessBoard: profile.can_access_board,
        canManageFreelancers: profile.can_manage_freelancers,
        mustChangePassword,
      },
    }, { headers: privateResponseHeaders });
  } catch {
    return NextResponse.json({ user: null }, { status: 200 });
  }
}
