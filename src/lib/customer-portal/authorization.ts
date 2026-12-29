import "server-only";
import { createHash } from "node:crypto";
import { getPool } from "@/lib/db/pool";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Authorize one customer record only. Never use this as a staff session. */
export async function verifyCustomerPortalAccess(token: string | null, shopId: string, customerId: string) {
  if (!token || !/^scp_[A-Za-z0-9_-]{43}$/.test(token) || !UUID.test(shopId) || !UUID.test(customerId)) return null;
  const digest = createHash("sha256").update(token).digest("hex");
  const { rows } = await getPool().query(
    `select s.account_id, g.customer_id, g.shop_id
       from private.customer_portal_sessions s
       join private.customer_portal_accounts a on a.id = s.account_id
       join private.customer_portal_grants g on g.account_id = a.id
       join public.customers c on c.id = g.customer_id and c.shop_id = g.shop_id
       join public.shops sh on sh.id = g.shop_id
      where s.token_digest = $1 and g.shop_id = $2 and g.customer_id = $3
        and s.revoked_at is null and s.expires_at > now()
        and a.email_verified_at is not null and a.disabled_at is null
        and g.revoked_at is null and sh.suspended_at is null`,
    [digest, shopId, customerId]
  );
  if (rows.length !== 1) return null;
  return { accountId: rows[0].account_id as string, customerId: rows[0].customer_id as string, shopId: rows[0].shop_id as string };
}
