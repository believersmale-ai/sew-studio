import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import type { Pool } from "pg";
import { digestDay, FIND_DETAILS, identityLabel, localGreeting, type DigestDetail } from "./studio-daily-digest.ts";

const PHONE = /^[1-9][0-9]{7,14}$/;
const TOKEN = /^[a-f0-9]{48}$/;
const hash = (value: string) => createHash("sha256").update(value).digest("hex");
const TEMPLATE = "sewsiness_daily_studio_alert";
export const WHATSAPP_CONSENT_VERSION = "studio-alert-v1";
export const WHATSAPP_LINK = "https://www.sewsiness.com/app";
export type WhatsAppConfig = { phone: string; senderId: string; version: string; token: string; appSecret: string; verifyToken: string };
export function whatsappConfig(): WhatsAppConfig | null {
  const config = {
    phone: process.env.SEWSINESS_WHATSAPP_SENDER_PHONE || "",
    senderId: process.env.SEWSINESS_WHATSAPP_PHONE_NUMBER_ID || "",
    version: process.env.SEWSINESS_WHATSAPP_GRAPH_VERSION || "",
    token: process.env.SEWSINESS_WHATSAPP_ACCESS_TOKEN || "",
    appSecret: process.env.SEWSINESS_WHATSAPP_APP_SECRET || "",
    verifyToken: process.env.SEWSINESS_WHATSAPP_WEBHOOK_VERIFY_TOKEN || "",
  };
  return PHONE.test(config.phone) && /^[0-9]{5,32}$/.test(config.senderId) &&
    /^v[0-9]{1,3}\.0$/.test(config.version) && config.token.length >= 20 &&
    config.appSecret.length >= 32 && config.verifyToken.length >= 32 ? config : null;
}
export function normalizeWhatsAppPhone(input: unknown): string | null {
  // Require explicit international format, never infer country.
  if (typeof input !== "string" || input.length > 40 || !/^\+[0-9 ()-]+$/.test(input)) return null;
  const digits = input.replace(/[^0-9]/g, "");
  return PHONE.test(digits) ? digits : null;
}
export function validWebhookSignature(raw: Uint8Array, signature: string | null, appSecret: string): boolean {
  if (appSecret.length < 32 || !signature || !/^sha256=[a-f0-9]{64}$/.test(signature)) return false;
  return timingSafeEqual(Buffer.from(signature.slice(7), "hex"), createHmac("sha256", appSecret).update(raw).digest());
}
// Match the same active, unambiguous owner model used for email, independently of email preferences.
const OWNER = `
  from public.shops s
  join public.profiles pr on pr.shop_id=s.id and pr.role='madam' and pr.is_active
  join public.studio_memberships m on m.shop_id=s.id and m.user_id=pr.id and m.role='madam' and m.status='active'
  join auth.users a on a.id=pr.id and lower(trim(a.email))=lower(trim(pr.email))
  where s.suspended_at is null and (a.banned_until is null or a.banned_until <= now())
    and not exists (select 1 from public.studio_memberships o where o.shop_id=s.id and o.user_id<>pr.id
      and o.role='madam' and o.status='active')`;
type Preference = { phone: string; verified_at: Date | null; expires_at: Date | null };
export async function whatsappPreference(pool: Pool, shop: string, owner: string) {
  const { rows } = await pool.query<Preference>(`
    select w.phone,w.verified_at,w.expires_at from private.studio_whatsapp_reminders w
    where w.shop_id=$1 and w.owner_id=$2 and w.consent_version='studio-alert-v1' and exists (select 1 ${OWNER}
      and s.id=w.shop_id and pr.id=w.owner_id and lower(trim(a.email))=w.consent_email)`, [shop, owner]);
  const row = rows[0];
  return { enabled: Boolean(row?.verified_at), pending: Boolean(row?.expires_at && row.expires_at > new Date()),
    maskedPhone: row ? "+" + "••••" + row.phone.slice(-4) : null };
}
export async function requestWhatsAppConsent(pool: Pool, shop: string, owner: string, phone: string, config: WhatsAppConfig) {
  if (!PHONE.test(phone)) return null;
  const challenge = randomBytes(24).toString("hex");
  // Replacing a preference first revokes the old verified phone. Only an inbound
  // matching challenge from the newly requested number can activate it.
  const { rowCount } = await pool.query(`
    insert into private.studio_whatsapp_reminders(shop_id,owner_id,consent_email,phone,challenge_hash,requested_at,expires_at)
    select s.id,pr.id,lower(trim(a.email)),$3,$4,now(),now()+interval '10 minutes' ${OWNER} and s.id=$1 and pr.id=$2
    on conflict(shop_id) do update set owner_id=excluded.owner_id,consent_email=excluded.consent_email,phone=excluded.phone,
      consent_version=excluded.consent_version,challenge_hash=excluded.challenge_hash,requested_at=excluded.requested_at,expires_at=excluded.expires_at,verified_at=null
    where studio_whatsapp_reminders.requested_at < now()-interval '1 minute'`, [shop,owner,phone,hash(challenge)]);
  return rowCount === 1 ? "https://wa.me/" + config.phone + "?text=" + encodeURIComponent("SEWSINESS START " + challenge) : null;
}
export async function disableWhatsApp(pool: Pool, shop: string, owner: string) {
  // Owner session is checked by the route; only that owner's row can be deleted.
  await pool.query("delete from private.studio_whatsapp_reminders where shop_id=$1 and owner_id=$2", [shop,owner]);
}
export async function processWhatsAppWebhook(pool: Pool, event: unknown, config: WhatsAppConfig, setup: boolean) {
  if (!event || typeof event !== "object") return;
  const envelope = event as { object?: unknown; entry?: unknown };
  if (envelope.object !== "whatsapp_business_account" || !Array.isArray(envelope.entry)) return;
  for (const entry of envelope.entry.slice(0, 100)) {
    if (!Array.isArray(entry?.changes)) continue;
    for (const change of entry.changes.slice(0, 100)) {
      const value = change?.value;
      if (change?.field !== "messages" || value?.messaging_product !== "whatsapp" || value?.metadata?.phone_number_id !== config.senderId) continue;
      if (Array.isArray(value.messages)) for (const msg of value.messages.slice(0, 100)) {
        if (msg?.type !== "text" || typeof msg.from !== "string" || !PHONE.test(msg.from) ||
            typeof msg.text?.body !== "string" || !/^\d{10}$/.test(String(msg.timestamp))) continue;
        const when = new Date(Number(msg.timestamp) * 1000);
        if (when.getTime() > Date.now() + 60_000) continue;
        const command = msg.text.body.trim();
        if (/^(STOP|UNSUBSCRIBE|STOP ALL)$/i.test(command)) {
          await pool.query("delete from private.studio_whatsapp_reminders where phone=$1 and requested_at<=$2::timestamptz+interval '1 second'", [msg.from,when]);
          continue;
        }
        const match = /^SEWSINESS START ([a-f0-9]{48})$/.exec(command);
        if (!setup || !match || !TOKEN.test(match[1])) continue;
        // The challenge is one-time, expires, is bound to the entered number
        // and current eligible owner. A different account cannot inherit it.
        try {
          await pool.query(`
            update private.studio_whatsapp_reminders w set verified_at=now(),challenge_hash=null,expires_at=null
            where w.phone=$1 and w.challenge_hash=$2 and w.verified_at is null and w.consent_version='studio-alert-v1' and w.expires_at>now()
              and $3::timestamptz>=w.requested_at-interval '5 seconds' and $3::timestamptz<=w.expires_at
              and exists (select 1 ${OWNER} and s.id=w.shop_id and pr.id=w.owner_id
                and lower(trim(a.email))=w.consent_email)
              and not exists (select 1 from private.studio_whatsapp_reminders other
                where other.phone=w.phone and other.shop_id<>w.shop_id and other.verified_at is not null)`,
            [msg.from,hash(match[1]),when]);
        } catch (e) {
          // Concurrent duplicate-phone claims are rejected by the unique index.
          if ((e as { code?: string }).code !== "23505") throw e;
        }
      }
      if (Array.isArray(value.statuses)) for (const status of value.statuses.slice(0,100)) {
        if (typeof status?.id !== "string" || status.id.length>512 ||
            !["delivered","read","failed"].includes(status.status)) continue;
        await pool.query(`update private.studio_whatsapp_deliveries set state=$2 where provider_id=$1
          and (state='accepted' or (state='delivered' and $2='read'))`, [status.id,status.status]);
      }
    }
  }
}
type Owner = { shop_id: string; owner_id: string; consent_email: string; phone: string; ownerName: string | null; studioName: string | null; country: string | null };
const ELIGIBLE = `
  select w.shop_id,w.owner_id,w.consent_email,w.phone,pr.full_name as "ownerName",s.name as "studioName",
    coalesce(nullif(trim(pr.country),''),(select nullif(trim(r.details->>'country'),'') from private.studio_registration_details r where r.shop_id=s.id)) as country
  from private.studio_whatsapp_reminders w
  join public.shops s on s.id=w.shop_id
  join public.profiles pr on pr.id=w.owner_id and pr.shop_id=s.id and pr.role='madam' and pr.is_active
  join public.studio_memberships m on m.shop_id=s.id and m.user_id=pr.id and m.role='madam' and m.status='active'
  join auth.users a on a.id=pr.id and lower(trim(a.email))=lower(trim(pr.email)) and lower(trim(a.email))=w.consent_email
  where w.verified_at is not null and w.consent_version='studio-alert-v1' and s.suspended_at is null and (a.banned_until is null or a.banned_until<=now())
    and not exists (select 1 from public.studio_memberships o where o.shop_id=s.id and o.user_id<>pr.id
      and o.role='madam' and o.status='active')`;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const CLOCK = /^(?:[01]\d|2[0-3]):[0-5]\d$/;
export function whatsappTemplateParams(owner: Pick<Owner,"ownerName"|"studioName"|"country">, details: DigestDetail[], now: Date): string[] | null {
  if (!details.length) return null;
  const summarize = (kind: DigestDetail["kind"]) => {
    const rows = details.filter(x=>x.kind===kind);
    if (!rows.length) return "0";
    const count = rows[0].total;
    if (!Number.isSafeInteger(count) || count<1 || count>1000000) return "See studio";
    const parts = rows.slice(0,2).flatMap(row => {
      if (!UUID.test(row.id) || !DATE.test(row.date) || !Number.isSafeInteger(row.days)) return [];
      const ref = "#" + row.id.slice(0,8);
      if (kind==="today_fittings") return CLOCK.test(row.clock) ? [ref + (row.clock==="00:00"?" time not specified":" at "+row.clock+" GMT")] : [];
      if (kind==="due_soon") return row.days>=0 && row.days<=7 ? [ref+" due "+row.date] : [];
      return row.days<0 ? [ref+" due "+row.date] : [];
    });
    return count + (parts.length ? " ("+parts.join("; ")+(count>parts.length?"; +"+(count-parts.length)+" more":"")+")" : "");
  };
  const name = identityLabel(owner.ownerName,60);
  const greeting = localGreeting(owner.country,now).replace(/,$/,"") + (name ? ", " + name : "");
  return [greeting,identityLabel(owner.studioName,80)||"Your studio",summarize("overdue_orders"),summarize("due_soon"),summarize("today_fittings"),summarize("overdue_tasks")];
}
async function deliver(owner: Owner, parameters: string[], config: WhatsAppConfig, fetcher: typeof fetch) {
  if (!PHONE.test(owner.phone)) return { state:"suppressed" };
  try {
    const response = await fetcher("https://graph.facebook.com/"+config.version+"/"+config.senderId+"/messages", {
      method:"POST", redirect:"error", headers:{"Content-Type":"application/json",Authorization:"Bearer "+config.token},
      body:JSON.stringify({messaging_product:"whatsapp",recipient_type:"individual",to:owner.phone,type:"template",
        template:{name:TEMPLATE,language:{code:"en"},components:[{type:"body",parameters:parameters.map(text=>({type:"text",text}))}]}}),
      signal:AbortSignal.timeout(10_000),
    });
    if (!response.ok) return { state:response.status>=400 && response.status<500 ? "failed" : "unconfirmed" };
    const reply = await response.json();
    const id = reply?.messages?.length===1 ? reply.messages[0]?.id : null;
    return typeof id==="string" && /^wamid\.[A-Za-z0-9_+/=-]{1,500}$/.test(id)
      ? { state:"accepted",providerId:id } : { state:"unconfirmed" };
  } catch { return { state:"unconfirmed" }; }
}
export async function runWhatsAppDigest(pool: Pool, now: Date, config: WhatsAppConfig, cap: number, fetcher=fetch) {
  const day = digestDay(now);
  if (!day) return "outside_window";
  if (!Number.isInteger(cap) || cap<1 || cap>50) return "not_configured";
  const connection = await pool.connect();
  let candidate: Owner | undefined;
  let details: DigestDetail[] = [];
  try {
    await connection.query("begin");
    await connection.query("set local statement_timeout='5s'");
    const lock = await connection.query("select pg_try_advisory_xact_lock(1240224,72401) acquired");
    if (!lock.rows[0].acquired) { await connection.query("rollback"); return "busy"; }
    const usage = await connection.query(`select count(*)::int attempted,
      count(*) filter(where attempted_at>=date_bin(interval '5 minutes',$2::timestamptz,'2000-01-01T00:00:00Z'::timestamptz))::int recent
      from private.studio_whatsapp_deliveries where digest_day=$1::date`, [day,now]);
    if (usage.rows[0].attempted>=cap || usage.rows[0].recent>=4) { await connection.query("commit"); return "rate_limited"; }
    // Select active actionable recipients independently of email; use the same
    // action detail query to preserve studio scope and data minimization.
    const result = await connection.query<Owner>(ELIGIBLE+`
      and not exists(select 1 from private.studio_whatsapp_deliveries d where d.shop_id=w.shop_id and d.digest_day=$1::date)
      and (exists(select 1 from public.orders o where o.shop_id=w.shop_id and o.delivery_date < (($1::date+8)::timestamp at time zone 'Africa/Accra')
        and o.status not in ('Completed','Collected/Delivered','Cancelled','Canceled') and coalesce(o.production_stage,'')<>'Collected/Delivered'
        and coalesce((select bool_and(enabled) from public.system_menu_settings where menu_key='orders'),true))
        or exists(select 1 from public.fittings f join public.orders o on o.id=f.order_id where o.shop_id=w.shop_id
          and f.status='Scheduled' and f.date>=($1::date::timestamp at time zone 'Africa/Accra') and f.date<(($1::date+1)::timestamp at time zone 'Africa/Accra')
          and (f.date=($1::date::timestamp at time zone 'Africa/Accra') or f.date>$2::timestamptz)
          and o.status not in ('Completed','Collected/Delivered','Cancelled','Canceled') and coalesce(o.production_stage,'')<>'Collected/Delivered'
          and coalesce((select bool_and(enabled) from public.system_menu_settings where menu_key='fittings'),true))
        or exists(select 1 from public.tasks t where t.shop_id=w.shop_id and t.due_date<($1::date::timestamp at time zone 'Africa/Accra')
          and t.status<>'Done' and coalesce((select bool_and(enabled) from public.system_menu_settings where menu_key='tasks'),true)))
      order by w.shop_id limit 1`,[day,now]);
    candidate=result.rows[0];
    if (candidate) {
      details=(await connection.query<DigestDetail>(FIND_DETAILS,[day,now,candidate.shop_id])).rows;
      if (!details.length) candidate=undefined;
      else await connection.query(`insert into private.studio_whatsapp_deliveries(shop_id,digest_day,state,attempted_at)
        values($1,$2,'dispatching',$3)`, [candidate.shop_id,day,now]);
    }
    await connection.query("commit");
  } catch(e) { await connection.query("rollback").catch(()=>{}); throw e; } finally { connection.release(); }
  if (!candidate) return "no_work";
  const current=(await pool.query<Owner>(ELIGIBLE+" and w.shop_id=$1 and w.owner_id=$2 and w.consent_email=$3 and w.phone=$4",
    [candidate.shop_id,candidate.owner_id,candidate.consent_email,candidate.phone])).rows[0];
  const parameters=current?whatsappTemplateParams(current,details,now):null;
  const result=current && parameters ? await deliver(current,parameters,config,fetcher) : {state:"suppressed"};
  await pool.query("update private.studio_whatsapp_deliveries set state=$3,provider_id=$4 where shop_id=$1 and digest_day=$2 and state='dispatching'",
    [candidate.shop_id,day,result.state,result.providerId??null]);
  return result.state;
}
