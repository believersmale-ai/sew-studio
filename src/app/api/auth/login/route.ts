import { NextResponse } from "next/server";
import { getTenant } from "@/lib/db/session";
import { getPool } from "@/lib/db/pool";
import { createRequestClient } from "@/lib/db/requestClient";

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

export async function POST(req: Request) {
  try {
    const body = await req.json().catch(()=>null);
    if (!body || typeof body !== "object" || Array.isArray(body)) return NextResponse.json({error:"Invalid login request."},{status:400});
    const { email, password, rememberMe, phone, mfaCode } = body;
    const usePhone=typeof phone==="string"&&phone.trim().length>0;
    if ((!usePhone && (typeof email !== "string" || !email.trim() || email.length > 254)) || (usePhone&&phone.length>40) || (mfaCode!==undefined&&(typeof mfaCode!=="string"||mfaCode.length>80)) || typeof password !== "string" || !password || password.length > 1024) {
      return NextResponse.json(
        { error: "Email and password are required." },
        { status: 400 }
      );
    }

    const db = await createRequestClient({ rememberMe: rememberMe === true });
    const { data, error } = await db.auth.signInWithPassword({
      email: usePhone?"":String(email).toLowerCase().trim(),
      ...(usePhone?{phone}:{}),
      password: String(password),mfaCode,
    });
    if (error || !data.user) {
      if(error?.code?.startsWith("mfa_"))return NextResponse.json({error:error.message,code:error.code},{status:error.status??401,headers:{"Cache-Control":"no-store"}});
      if(error?.status===429)return NextResponse.json({error:"Too many attempts. Try again later."},{status:429});
      if(error?.message==="Confirm your studio email before signing in.") return NextResponse.json({error:error.message},{status:403});
      return NextResponse.json({ error: "Invalid email or password." }, { status: 401 });
    }

    const { data: profile } = await db
      .from("profiles")
      .select(
        "id, email, full_name, role, gender, phone, avatar_url, shop_id, can_access_orders, can_access_board, can_manage_freelancers, shop:shops(id, name, slug, currency, plan, trial_started_at, trial_ends_at, suspended_at, suspended_reason)"
      )
      .eq("id", data.user.id)
      .maybeSingle();

    if (!profile) {
      // Auth user exists but has no shop profile — most likely this email
      // belongs to a freelancer account instead. Sign them back out of this
      // session (they're not a shop member) and say so clearly.
      await db.auth.signOut();
      return NextResponse.json(
        { error: "No shop account found for that email. Freelancers should sign in at /freelancer." },
        { status: 401 }
      );
    }

    const shop = profile.shop as {
      suspended_at: string | null;
      suspended_reason: string | null;
    } | null;
    if (shop?.suspended_at) {
      await db.auth.signOut();
      return NextResponse.json(
        {
          error: shop.suspended_reason
            ? `This studio's account is suspended: ${shop.suspended_reason}`
            : "This studio's account is currently suspended. Contact support for help.",
        },
        { status: 403 }
      );
    }

    const tenant = await getTenant();
    if (!tenant || tenant.userId !== data.user.id || tenant.shopId !== profile.shop_id) {
      await db.auth.signOut();
      return NextResponse.json({error:"Studio access is unavailable. Contact your studio administrator."},{status:403});
    }
    const mustChangePassword = await needsPasswordChange(data.user.id);
    return NextResponse.json({
      user: {
        id: profile.id,
        email: profile.email,
        fullName: profile.full_name,
        role: profile.role,
        gender: profile.gender,
        phone: profile.phone,
        avatarUrl: profile.avatar_url,
        shopId: profile.shop_id,
        shop: profile.shop,
        canAccessOrders: profile.can_access_orders,
        canAccessBoard: profile.can_access_board,
        canManageFreelancers: profile.can_manage_freelancers,
        mustChangePassword,
      },
    });
  } catch (error) {
    console.warn("[auth/login] request unavailable");
    return NextResponse.json(
      { error: "Could not sign you in. Please try again." },
      { status: 500 }
    );
  }
}
