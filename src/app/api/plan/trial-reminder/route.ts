import { NextResponse } from "next/server";
import { getTenant } from "@/lib/db/session";
import { getPool } from "@/lib/db/pool";

const headers = { "Cache-Control": "private, no-store" };
const reply = (reminder: { daysRemaining: number; trialEndsAt: Date } | null, status = 200) =>
  NextResponse.json({ reminder }, { status, headers });

// Read-only eligibility and atomic reservation share the same server-side
// policy. A studio visit outside the reminder window must not send a write.
const eligibleSql = `
         SELECT s.id AS shop_id, s.trial_ends_at,
                ceil(extract(epoch FROM (s.trial_ends_at - statement_timestamp())) / 86400)::int AS days_remaining,
                (statement_timestamp() AT TIME ZONE 'Africa/Accra')::date AS today
         FROM public.shops s
         JOIN public.profiles p ON p.shop_id = s.id AND p.id = $2
         JOIN public.studio_memberships m ON m.shop_id = s.id AND m.user_id = p.id
         WHERE s.id = $1 AND s.plan = 'trial'
           AND s.suspended_at IS NULL AND p.role = 'madam' AND p.is_active = true
           AND m.role = 'madam' AND m.status = 'active'
           AND NOT EXISTS (SELECT 1 FROM private.credentials c WHERE c.user_id = p.id AND c.must_change_password = true)
           AND s.trial_ends_at IS NOT NULL AND isfinite(s.trial_ends_at)
           AND s.trial_ends_at > statement_timestamp()
           AND s.trial_ends_at <= statement_timestamp() + interval '336 hours'
`;

const eligibilityReply = (eligible: boolean, status = 200) =>
  NextResponse.json({ eligible }, { status, headers });

export async function GET() {
  const tenant = await getTenant();
  if (!tenant) return eligibilityReply(false, 401);
  if (tenant.role !== "madam") return eligibilityReply(false, 403);

  try {
    const { rows } = await getPool().query<{ eligible: boolean }>(
      `WITH eligible AS (${eligibleSql})
       SELECT EXISTS (
         SELECT 1 FROM eligible e
         WHERE e.days_remaining BETWEEN 1 AND 14
           AND NOT EXISTS (
             SELECT 1 FROM private.studio_trial_reminders r
             WHERE r.shop_id = e.shop_id AND r.shown_on >= e.today
           )
       ) AS eligible`,
      [tenant.shopId, tenant.userId]
    );
    return eligibilityReply(rows[0]?.eligible === true);
  } catch (error) {
    console.error("[trial-reminder] Could not check eligibility", error instanceof Error ? error.message : "Unknown error");
    return eligibilityReply(false, 503);
  }
}

/** Reserve today's reminder once across tabs, sessions and devices.
 * The actual stored trial expiry (including any existing extensions) is the
 * authority. Neither an upgrade nor a change to the trial is performed here. */
export async function POST(request: Request) {
  // A cross-origin page cannot add this header without a successful preflight.
  if (request.headers.get("X-Sewsiness-Trial-Reminder") !== "open") return reply(null, 403);
  const tenant = await getTenant();
  if (!tenant) return reply(null, 401);
  if (tenant.role !== "madam") return reply(null, 403);

  try {
    const { rows } = await getPool().query<{ days_remaining: number; trial_ends_at: Date }>(
      `WITH eligible AS (
         ${eligibleSql}
       ), claimed AS (
         INSERT INTO private.studio_trial_reminders (shop_id, shown_on)
         SELECT shop_id, today FROM eligible
         WHERE days_remaining BETWEEN 1 AND 14
         ON CONFLICT (shop_id) DO UPDATE SET shown_on = excluded.shown_on
         WHERE private.studio_trial_reminders.shown_on < excluded.shown_on
         RETURNING shop_id
       )
       SELECT e.days_remaining, e.trial_ends_at
       FROM eligible e JOIN claimed c USING (shop_id)`,
      [tenant.shopId, tenant.userId]
    );
    const row = rows[0];
    return reply(row ? { daysRemaining: row.days_remaining, trialEndsAt: row.trial_ends_at } : null);
  } catch (error) {
    console.error("[trial-reminder] Could not check daily reminder", error instanceof Error ? error.message : "Unknown error");
    // A failed check must never block a studio's workflow.
    return reply(null, 503);
  }
}
