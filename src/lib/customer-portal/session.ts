import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { getPool } from "@/lib/db/pool";

const digest = (token: string) => createHash("sha256").update(token).digest("hex");

/** Call only after successful password verification and login throttling.
 * Bind issuance to the verified credential hash to reject concurrent password changes.
 */
export async function issueCustomerSession(accountId: string, verifiedPasswordHash: string) {
  const token = "scp_" + randomBytes(32).toString("base64url");
  const result = await getPool().query(
    `insert into private.customer_portal_sessions (account_id, token_digest, expires_at)
     select id, $2, now() + interval '24 hours'
     from private.customer_portal_accounts
     where id = $1 and password_hash = $3 and email_verified_at is not null and disabled_at is null
     returning expires_at`,
    [accountId, digest(token), verifiedPasswordHash]
  );
  if (result.rowCount !== 1) return null;
  return { token, expiresAt: result.rows[0].expires_at };
}

export async function revokeCustomerSession(token: string | null) {
  if (!token || !/^scp_[A-Za-z0-9_-]{43}$/.test(token)) return;
  await getPool().query(
    "update private.customer_portal_sessions set revoked_at = now() where token_digest = $1 and revoked_at is null",
    [digest(token)]
  );
}
