import { createHash, timingSafeEqual } from "node:crypto";
import type { Pool } from "pg";

export const DAILY_DIGEST_TYPE = "daily_digest";
export const DAILY_DIGEST_URL = "https://www.sewsiness.com/app";
export const DIGEST_MAILBOX = /^[^\s<>,;@]+@[^\s<>,;@]+\.[^\s<>,;@]+$/;
const EXEC_URL = /^https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec$/;
const sha = (value: string) => createHash("sha256").update(value).digest();
const accraClock = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Africa/Accra", year: "numeric", month: "2-digit", day: "2-digit",
  hour: "2-digit", hourCycle: "h23",
});

export function authorizeDigestSchedule(expected: string | undefined, authorization: string | null): boolean {
  if (!expected || expected.length < 32 || !authorization?.startsWith("Bearer ") || authorization.length > 512) return false;
  return timingSafeEqual(sha(expected), sha(authorization.slice(7)));
}
export function digestDay(now: Date): string | null {
  const parts = Object.fromEntries(accraClock.formatToParts(now).map(({ type, value }) => [type, value]));
  return parts.hour === "07" ? parts.year + "-" + parts.month + "-" + parts.day : null;
}

type Totals = { overdue_orders: number; due_soon: number; today_fittings: number; overdue_tasks: number };
type Candidate = Totals & { shop_id: string; email: string; owner_id: string };
type Script = { url: string; secret: string };
type Result = "accepted" | "retryable" | "failed" | "unconfirmed";
export function digestMessage(counts: Totals) {
  const items = [
    [counts.overdue_orders, "Overdue orders"],
    [counts.due_soon, "Orders due within 7 days"],
    [counts.today_fittings, "Today's fittings"],
    [counts.overdue_tasks, "Overdue tasks"],
  ] as const;
  const lines = items.filter(([count]) => count > 0).map(([count, label]) => label + ": " + count);
  if (!lines.length) return null;
  return {
    title: "Sewsiness: Your studio needs attention today",
    body: [
      "Good morning,", "Here is what needs your attention in Sewsiness today:",
      lines.join("\n"), "Open your Dashboard for details:", DAILY_DIGEST_URL,
      "Warm regards,\nOffice of the CEO, Sewsiness",
    ].join("\n\n"),
  };
}

// The eligible owner must still control the recorded login address and studio.
const ELIGIBLE = `
  from public.studio_daily_digest_preferences p
  join public.shops s on s.id=p.shop_id and s.suspended_at is null
  join public.profiles pr on pr.id=p.owner_id and pr.shop_id=p.shop_id and pr.role='madam' and pr.is_active
  join public.studio_memberships m on m.shop_id=p.shop_id and m.user_id=p.owner_id and m.role='madam' and m.status='active'
  join auth.users a on a.id=p.owner_id and lower(trim(a.email))=p.consent_email and lower(trim(pr.email))=p.consent_email
  where (a.banned_until is null or a.banned_until <= now())`;

const FIND_NEXT = `
  with eligible as (select p.shop_id,p.owner_id,p.consent_email as email ${ELIGIBLE}),
  bounds as (select ($1::date::timestamp at time zone 'Africa/Accra') as day_start,
                    (($1::date+1)::timestamp at time zone 'Africa/Accra') as next_day,
                    (($1::date+8)::timestamp at time zone 'Africa/Accra') as due_end),
  modules as (
    select coalesce(bool_and(enabled) filter(where menu_key='orders'),true) as orders,
           coalesce(bool_and(enabled) filter(where menu_key='fittings'),true) as fittings,
           coalesce(bool_and(enabled) filter(where menu_key='tasks'),true) as tasks
      from public.system_menu_settings
  )
  select e.shop_id,e.owner_id,e.email, od.overdue_orders,od.due_soon,ft.today_fittings,tk.overdue_tasks
  from eligible e cross join bounds b cross join modules mo
  left join public.studio_daily_digest_deliveries d on d.shop_id=e.shop_id and d.digest_day=$1::date
  cross join lateral (
    select count(*) filter(where o.delivery_date < b.day_start)::int as overdue_orders,
           count(*) filter(where o.delivery_date >= b.day_start and o.delivery_date < b.due_end)::int as due_soon
      from public.orders o
     where mo.orders and o.shop_id=e.shop_id and o.delivery_date < b.due_end
       and o.status not in ('Completed','Collected/Delivered','Cancelled','Canceled')
       and coalesce(o.production_stage,'') <> 'Collected/Delivered'
  ) od
  cross join lateral (
    select count(*)::int as today_fittings
      from public.fittings f join public.orders o on o.id=f.order_id
     where mo.fittings and o.shop_id=e.shop_id and f.status='Scheduled'
       and f.date >= b.day_start and f.date < b.next_day
       and (f.date=b.day_start or f.date > $2::timestamptz)
       and o.status not in ('Completed','Collected/Delivered','Cancelled','Canceled')
       and coalesce(o.production_stage,'') <> 'Collected/Delivered'
  ) ft
  cross join lateral (
    select count(*)::int as overdue_tasks from public.tasks t
     where mo.tasks and t.shop_id=e.shop_id and t.due_date < b.day_start and t.status <> 'Done'
  ) tk
  where (d.shop_id is null or (d.state='retryable' and d.attempts<3 and d.attempted_at <= $2::timestamptz-interval '10 minutes'))
    and od.overdue_orders+od.due_soon+ft.today_fittings+tk.overdue_tasks > 0
  order by d.shop_id is not null, e.shop_id limit 1`;

export function appsScriptReady(script: Script): boolean {
  return EXEC_URL.test(script.url) && script.secret.length >= 32;
}

async function deliver(candidate: Candidate, script: Script, fetchMail: typeof fetch): Promise<Result> {
  const content = digestMessage(candidate);
  if (!content || candidate.email.length > 254 || !DIGEST_MAILBOX.test(candidate.email)) return "failed";
  try {
    const response = await fetchMail(script.url, {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        secret: script.secret, channel: "email", recipient: candidate.email, type: DAILY_DIGEST_TYPE, ...content,
      }),
      signal: AbortSignal.timeout(10_000),
    });
    if (!response.ok) return "unconfirmed";
    const reply: unknown = await response.json();
    if (!reply || typeof reply !== "object") return "unconfirmed";
    const { ok, code } = reply as { ok?: unknown; code?: unknown };
    if (ok === true && code === "accepted") return "accepted";
    // These codes are defined by the script to occur before attempting delivery.
    // No retry on network errors, malformed responses or send_unconfirmed.
    if (ok === false && code === "quota_exhausted") return "retryable";
    if (ok === false && typeof code === "string" && [
      "unauthorized", "bad_request", "bad_message", "unsupported_channel", "unsupported_type",
      "type_not_enabled", "template_not_enabled", "digest_not_enabled", "pilot_only", "not_enabled", "sender_unverified",
    ].includes(code)) return "failed";
    return "unconfirmed";
  } catch {
    return "unconfirmed";
  }
}

/** Claim before sending. A crash after claim leaves dispatching; nothing retries that row. */
export async function runStudioDigest(pool: Pool, now: Date, script: Script, cap = 40, fetchMail = fetch, batchRate = 1) {
  const day = digestDay(now);
  if (!day) return "outside_window";
  if (!appsScriptReady(script)) return "not_configured";
  const limit = Number.isInteger(cap) && cap >= 1 && cap <= 50 ? cap : 40;
  const connection = await pool.connect();
  let candidate: Candidate | undefined;
  try {
    await connection.query("begin");
    await connection.query("set local statement_timeout = '5s'");
    const { rows: lock } = await connection.query("select pg_try_advisory_xact_lock(1240224, 72400) as acquired");
    if (!lock[0].acquired) { await connection.query("rollback"); return "busy"; }
    const { rows: usage } = await connection.query(
      "select coalesce(sum(attempts),0)::int as attempted, count(*) filter(where attempted_at >= date_bin(interval '5 minutes',$2::timestamptz,'2000-01-01T00:00:00Z'::timestamptz))::int as recent from public.studio_daily_digest_deliveries where digest_day=$1::date", [day, now],
    );
    if (usage[0].attempted >= limit || usage[0].recent >= Math.min(Math.max(batchRate, 1), 4)) { await connection.query("commit"); return "rate_limited"; }
    const result = await connection.query<Candidate>(FIND_NEXT, [day, now]);
    candidate = result.rows[0];
    if (candidate) {
      await connection.query(`
        insert into public.studio_daily_digest_deliveries(shop_id,digest_day,state,attempts,attempted_at)
        values ($1,$2::date,'dispatching',1,$3)
        on conflict(shop_id,digest_day) do update set state='dispatching',
          attempts=studio_daily_digest_deliveries.attempts+1,attempted_at=excluded.attempted_at
      `, [candidate.shop_id, day, now]);
    }
    await connection.query("commit");
  } catch (error) {
    await connection.query("rollback").catch(() => {});
    throw error;
  } finally {
    connection.release();
  }
  if (!candidate) return "no_work";
  // A different owner/address cannot inherit consent. Recheck right before sending.
  const { rowCount } = await pool.query(
    "select 1 " + ELIGIBLE + " and p.shop_id=$1 and p.owner_id=$2 and p.consent_email=$3",
    [candidate.shop_id, candidate.owner_id, candidate.email],
  );
  const state = rowCount ? await deliver(candidate, script, fetchMail) : "suppressed";
  await pool.query(
    "update public.studio_daily_digest_deliveries set state=$3 where shop_id=$1 and digest_day=$2::date and state='dispatching'",
    [candidate.shop_id, day, state],
  );
  return state;
}

export async function digestPreference(pool: Pool, shop: string, owner: string, enabled?: boolean) {
  if (enabled === false) {
    await pool.query("delete from public.studio_daily_digest_preferences where shop_id=$1 and owner_id=$2", [shop, owner]);
    return false;
  }
  if (enabled === true) {
    // Resolve address in the database; never accept a user-selected recipient.
    const result = await pool.query(`
      insert into public.studio_daily_digest_preferences(shop_id,owner_id,consent_email)
      select s.id,pr.id,lower(trim(a.email))
      from public.shops s join public.profiles pr on pr.shop_id=s.id
      join auth.users a on a.id=pr.id and lower(trim(a.email))=lower(trim(pr.email))
      join public.studio_memberships m on m.shop_id=s.id and m.user_id=pr.id
      where s.id=$1 and pr.id=$2 and s.suspended_at is null and pr.is_active and pr.role='madam'
        and m.role='madam' and m.status='active' and (a.banned_until is null or a.banned_until <= now())
        and length(a.email) <= 254 and a.email ~ $3
      on conflict(shop_id) do update set owner_id=excluded.owner_id,consent_email=excluded.consent_email,enabled_at=now()
      where studio_daily_digest_preferences.owner_id=excluded.owner_id
         or not exists (
          select 1 from public.profiles old join public.studio_memberships m
            on m.user_id=old.id and m.shop_id=old.shop_id
          where old.shop_id=$1 and old.id=studio_daily_digest_preferences.owner_id
            and old.is_active and old.role='madam' and m.role='madam' and m.status='active'
        )
      returning shop_id
    `, [shop, owner, DIGEST_MAILBOX.source.replaceAll("\\s", "[:space:]").replaceAll("\\.", "[.]")]);
    return result.rowCount === 1;
  }
  const { rowCount } = await pool.query("select 1 " + ELIGIBLE + " and p.shop_id=$1 and p.owner_id=$2", [shop, owner]);
  return rowCount === 1;
}
