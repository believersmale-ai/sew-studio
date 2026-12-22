import type { PoolClient } from "pg";
import { getPool } from "@/lib/db/pool";
import { sendEmailDetailed } from "@/lib/mailer";

export function studioWelcomeMessage(studioName: string) {
  const candidate = studioName.replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029]+/g, " ").trim().slice(0, 120).trim();
  const name = candidate && !/https?:\/\//i.test(candidate) ? candidate : "your studio";
  const title = `Welcome to Sewsiness, ${name}!`;
  const body = `${title}\n\nYour studio is ready. Use the email and password you chose at registration to sign in. If you forget your password, select Forgot password on the sign-in page.\n\nhttps://www.sewsiness.com/app\n\nWarm regards,\nOffice of the CEO, Sewsiness`;
  return { title, body };
}

export async function createStudioOwnerWelcome(client: PoolClient, shopId: string, ownerId: string, studioName: string) {
  const {title, body} = studioWelcomeMessage(studioName);
  await client.query(
    `insert into private.studio_owner_welcomes (shop_id, owner_id, title, body)
     values ($1, $2, $3, $4) on conflict (shop_id, owner_id) do nothing`,
    [shopId, ownerId, title, body],
  );
}

// The claim happens before the email request. Never retry an ambiguous outcome
// automatically: a provider can accept the message before a connection drops.
export async function deliverStudioOwnerWelcome(shopId: string, ownerId: string, registeredEmail: string) {
  if (process.env.STUDIO_OWNER_WELCOME_EMAIL_ENABLED !== "true") return;
  const pool = getPool();
  const { rows } = await pool.query<{title:string;body:string;email:string}>(
    `update private.studio_owner_welcomes w set email_state = 'attempting'
     from public.profiles p, auth.users u, public.shops s, public.studio_memberships m
     where w.shop_id = $1 and w.owner_id = $2 and w.email_state = 'pending'
       and p.id = w.owner_id and p.shop_id = w.shop_id and p.role = 'madam' and p.is_active = true
       and u.id = w.owner_id and lower(u.email) = lower(p.email) and lower(u.email) = $3
       and s.id = w.shop_id and s.suspended_at is null
       and m.user_id = w.owner_id and m.shop_id = w.shop_id and m.role = 'madam' and m.status = 'active'
     returning w.title, w.body, u.email`,
    [shopId, ownerId, registeredEmail],
  );
  const notice = rows[0];
  if (!notice) return;
  let state = "unconfirmed";
  try {
    if ((await sendEmailDetailed({to:notice.email, subject:notice.title, body:notice.body, type:"studio_owner_welcome"})).ok) state = "accepted";
  } finally {
    await pool.query("update private.studio_owner_welcomes set email_state = $3 where shop_id = $1 and owner_id = $2 and email_state = 'attempting'", [shopId, ownerId, state]);
  }
}
