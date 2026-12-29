import { NextResponse } from "next/server";
import type { PoolClient } from "pg";
import { createAdminClient } from "@/lib/db/adminClient";
import { createRequestClient } from "@/lib/db/requestClient";
import {googleSignupProof,consumeGoogleSignup,clearGoogleSignup} from "@/lib/alternative-auth/google-signup";
import {requestPublicOrigin} from "@/lib/public-links";
import { findIdentityConflict, identityErrorMessage, isPlausiblePhone, MESSAGES } from "@/lib/identity";
import { validateStudioContact, validateStudioDetails, validStudioPhone } from "@/lib/studio-registration";

import { validatePersonalConsent } from "@/lib/account-consent-policy";
import { recordRegistrationConsent } from "@/lib/account-consent.server";
import { trialEndDate } from "@/lib/studio-trial";
import { createStudioOwnerWelcome, deliverStudioOwnerWelcome } from "@/lib/studio-owner-welcome";
import { studioActivationEnabled,registrationMailConfigured,reserveStudioActivationRequest,newStudioVerification,stageStudioActivation,deliverStudioActivation } from "@/lib/studio-registration-activation";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function slugify(name: string): string {
  return (
    name
      .toLowerCase()
      .trim()
      .replace(/[^a-z0-9\s-]/g, "")
      .replace(/[\s_-]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 40) || `shop-${Date.now()}`
  );
}

// Register a new shop + owner (madam).
//
// Uses the service-role client throughout: RLS on `shops`/`profiles` has no
// INSERT policy for ordinary users (by design — you can't create a shop as
// a shop member you aren't a member of yet), so this privileged, one-time
// bootstrap sequence has to run outside RLS. Once created, the owner signs
// in normally and every subsequent request is RLS-scoped as usual.
export async function POST(req: Request) {
  const admin = createAdminClient();
  let createdAuthUserId: string | null = null;
  let createdShopId: string | null = null;

  try {
    const body = await req.json().catch(() => null);
    if (!body || typeof body !== "object" || Array.isArray(body)) {
      return NextResponse.json({ error: "A valid registration request is required." }, { status: 400 });
    }
    const googleSignup=body.googleSignup===true;
    let providerProof:string|undefined;
    if(googleSignup){
      if(req.headers.get("sec-fetch-site")==="cross-site"||req.headers.get("origin")!==requestPublicOrigin(req))return NextResponse.json({error:"Invalid registration."},{status:403});
      try{providerProof=await googleSignupProof();}catch{return NextResponse.json({error:"Verify Google again before continuing."},{status:400});}
    }
    const consent=validatePersonalConsent(body.consent,"madam");
    if(!consent)return NextResponse.json({error:"Review and acknowledge the current Terms of Use and Privacy Policy. Optional AI choices require your own adult eligibility confirmation."},{status:400});
    const shopName = typeof body.shopName === "string" ? body.shopName.trim() : "";
    const fullName = typeof body.fullName === "string" ? body.fullName.trim() : "";
    const emailNorm = typeof body.email === "string" ? body.email.toLowerCase().trim() : "";
    const password = typeof body.password === "string" ? body.password : "";
    const gender = typeof body.gender === "string" ? body.gender : "Female";
    if (!shopName || !fullName || !emailNorm || !password) {
      return NextResponse.json(
        { error: "Shop name, your name, email and password are required." },
        { status: 400 }
      );
    }
    if (shopName.length > 120 || fullName.length > 120 || emailNorm.length > 254) {
      return NextResponse.json({ error: "Shop name and your name must be 120 characters or fewer, and email must be 254 characters or fewer." }, { status: 400 });
    }
    if (!EMAIL_RE.test(emailNorm)) {
      return NextResponse.json({ error: "Please enter a valid email address." }, { status: 400 });
    }
    if (password.length > 1024) return NextResponse.json({error:"Password is too long."},{status:400});
    if (password.length < 8) {
      return NextResponse.json({ error: "Password must be at least 8 characters." }, { status: 400 });
    }
    if (body.phone != null && (typeof body.phone !== "string" || !validStudioPhone(body.phone.trim()) || (body.phone.trim() && !isPlausiblePhone(body.phone)))) {
      return NextResponse.json({ error: MESSAGES.badPhone }, { status: 400 });
    }

    const registration = body.registration === undefined ? null : validateStudioDetails(body.registration);
    if (registration?.error) return NextResponse.json({error:registration.error},{status:400});
    const contactResult = validateStudioContact(body);
    if (contactResult.error) return NextResponse.json({error:contactResult.error},{status:400});
    const contact = contactResult.contact!;

    const verificationRequired=studioActivationEnabled();
    if(verificationRequired && !await registrationMailConfigured()) return NextResponse.json({error:"Studio registration is temporarily unavailable. Try again later."},{status:503});
    if(verificationRequired && !await reserveStudioActivationRequest(req,"register")) return NextResponse.json({error:"Too many registration attempts. Please try again later."},{status:429});
    const verification=verificationRequired?newStudioVerification():null;

    // One account per email (Gmail dots / "+tags" count as the same address).
    const emailConflict = await findIdentityConflict(admin, { email: emailNorm, phone: body.phone });
    if (emailConflict) {
      return NextResponse.json({ error: emailConflict.message }, { status: 409 });
    }

    if (!["Male","Female"].includes(gender)) return NextResponse.json({error:"Invalid gender selection."},{status:400});
    const ownerGender = gender;
    const ownerLabel = ownerGender === "Male" ? "Master" : "Madam";
    const normalizedPhone = typeof body.phone === "string" ? body.phone.trim() || null : null;

    // Keep the auth identity, shop, default settings and owner profile in the
    // same transaction so a failed insert cannot leave a partial shop behind.
    const { data: authData, error: authError } = await admin.auth.admin.createUser({
      email: emailNorm,
      password,
      email_confirm: true,
      provision: async (client: PoolClient, user) => {
        await client.query("select pg_advisory_xact_lock(hashtextextended(public.normalize_email($1),98234))",[emailNorm]);
        if(providerProof)await consumeGoogleSignup(client,providerProof,emailNorm,user.id);
        const baseSlug = slugify(shopName);
        await client.query("select pg_advisory_xact_lock(hashtext($1))", [baseSlug]);

        const trialStart = new Date();
        const trialExpiry = trialEndDate(trialStart);
        let shop: {
          id: string;
          name: string;
          slug: string;
          currency: string;
          plan: string;
          trial_started_at: string;
          trial_ends_at: string;
        } | undefined;
        for (let suffix = 0; suffix < 10_000 && !shop; suffix++) {
          const suffixText = suffix ? `-${suffix}` : "";
          const candidate = `${baseSlug.slice(0, 40 - suffixText.length)}${suffixText}`;
          const result = await client.query(
            `insert into public.shops (name, slug, plan, currency, trial_started_at, trial_ends_at)
             values ($1, $2, 'trial', $3, $4, $5)
             on conflict (slug) do nothing
             returning id, name, slug, currency, plan, trial_started_at, trial_ends_at`,
            [shopName, candidate, contact.currency, trialStart.toISOString(), trialExpiry.toISOString()]
          );
          shop = result.rows[0];
        }
        if (!shop) throw new Error("Could not allocate a unique shop address.");
        await client.query(
          `insert into public.settings (shop_id, owner_gender, studio_name, currency, contact_phone, contact_email, address, tax_id)
           values ($1,$2,$3,$4,$5,$6,$7,$8)`,
          [shop.id,ownerLabel,shopName,contact.currency,contact.contactPhone,contact.contactEmail,contact.address,contact.taxId]
        );
        await client.query(
          `insert into public.profiles
            (id, email, full_name, role, gender, phone, shop_id)
           values ($1, $2, $3, 'madam', $4, $5, $6)`,
          [user.id, emailNorm, fullName, ownerGender, normalizedPhone, shop.id]
        );
        if (registration?.details) {
          await client.query("insert into private.studio_registration_details(shop_id,details) values($1,$2::jsonb)",[shop.id,JSON.stringify(registration.details)]);
        }
        await recordRegistrationConsent(client,user.id,shop.id,consent);
        if(verification) await stageStudioActivation(client,user.id,emailNorm,verification);
        await createStudioOwnerWelcome(client, shop.id, user.id, shop.name);
        return shop;
      },
    });
    if (authError || !authData.user) {
      const message = authError?.message ?? "";
      if (message.toLowerCase().includes("already")) {
        return NextResponse.json(
          { error: "An account with that email already exists." },
          { status: 409 }
        );
      }
      throw authError ?? new Error("Could not create the auth user.");
    }
    createdAuthUserId = authData.user.id;
    const shop = authData.provisioned;
    if (!shop) throw new Error("Shop registration completed without a shop record.");
    createdShopId = shop.id;
    if(providerProof)await clearGoogleSignup().catch(()=>{});
    if(verification) {
      // Account is pending. No session cookie, no user payload, no rollback if
      // mail delivery is uncertain. The resend path allows safe recovery.
      const accepted=await deliverStudioActivation(emailNorm,verification).catch(()=>false);
      return NextResponse.json({activationRequired:true,delivery:accepted?"accepted":"unconfirmed"},{status:202,headers:{"Cache-Control":"private, no-store"}});
    }

    const { data: profile, error: profileError } = await admin
      .from("profiles")
      .select("id, email, full_name, role, gender, phone, shop_id")
      .eq("id", createdAuthUserId)
      .single();
    if (profileError || !profile) throw profileError ?? new Error("Could not load the owner profile.");

    // Sign the new owner in for real (sets the session cookies
    //    via the request-bound server client) so they land straight in the app.
    const db = await createRequestClient();
    const { error: signInError } = await db.auth.signInWithPassword({
      email: emailNorm,
      password,
    });
    if (signInError) throw signInError;

    // The notification was committed with registration; mail transport cannot roll it back.
    try {
      await deliverStudioOwnerWelcome(shop.id, profile.id, emailNorm);
    } catch {
      console.error('[auth/register] studio welcome delivery unconfirmed');
    }

    return NextResponse.json({
      user: {
        id: profile.id,
        email: profile.email,
        fullName: profile.full_name,
        role: profile.role,
        gender: profile.gender,
        phone: profile.phone,
        shopId: shop.id,
        shop: {
          id: shop.id,
          name: shop.name,
          slug: shop.slug,
          currency: shop.currency,
          plan: shop.plan,
          trial_started_at: shop.trial_started_at,
          trial_ends_at: shop.trial_ends_at,
        },
      },
    }, {headers:{"Cache-Control":"private, no-store"}});
  } catch (error) {
    console.error("[auth/register] registration failed");
    // Auth/profile creation is transactional; this cleanup only covers a
    // failure after commit (for example, when the session cookie cannot be set).
    if (createdShopId) {
      const { error: shopCleanupError } = await admin.from("shops").delete().eq("id", createdShopId);
      if (shopCleanupError) console.warn("[auth/register] shop cleanup failed");
    }
    if (createdAuthUserId) {
      const { error: authCleanupError } = await admin.auth.admin.deleteUser(createdAuthUserId);
      if (authCleanupError) console.warn("[auth/register] auth cleanup failed");
    }
    const friendly = identityErrorMessage(error);
    if (friendly) return NextResponse.json({ error: friendly }, { status: 409 });
    return NextResponse.json(
      { error: "Could not create your shop. Please try again." },
      { status: 500 }
    );
  }
}
