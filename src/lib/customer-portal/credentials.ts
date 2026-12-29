import "server-only";
import { createHash } from "node:crypto";
import { hash, verify } from "@node-rs/argon2";
import { getPool } from "@/lib/db/pool";
import { issueCustomerSession } from "./session";

const digest = (value: string) => createHash("sha256").update(value).digest("hex");
let dummyHash: Promise<string> | undefined;
export function normalizeCustomerEmail(value: string) {
  const email = value.trim().toLowerCase();
  return email.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ? email : null;
}

// Reserve both budgets atomically before expensive hashing. IP must come from trusted ingress.
async function reserveAttempt(email: string, ip: string) {
  const keys = [{key:"customer:account:"+digest(email),max:8},{key:"customer:ip:"+digest(ip),max:30}];
  const db = await getPool().connect();
  try {
    await db.query("begin");
    for (const item of keys.sort((a,b)=>a.key.localeCompare(b.key))) {
      const result = await db.query(
        `insert into private.login_attempts(key,failures,reset_at)
          values ($1,1,now()+interval '15 minutes')
          on conflict(key) do update set
          failures=case when private.login_attempts.reset_at<=now() then 1 else private.login_attempts.failures+1 end,
          reset_at=case when private.login_attempts.reset_at<=now() then now()+interval '15 minutes' else private.login_attempts.reset_at end
          where private.login_attempts.reset_at<=now() or private.login_attempts.failures<$2
          returning key`,[item.key,item.max]);
      if(result.rowCount!==1){await db.query("rollback");return false;}
    }
    await db.query("commit");return true;
  } catch(error){await db.query("rollback").catch(()=>{});throw error;}
  finally{db.release();}
}

export async function authenticateCustomer(emailInput: string, password: string, trustedIp: string) {
  const email = normalizeCustomerEmail(emailInput);
  if(!email || !password || password.length>1024 || !trustedIp || trustedIp.length>128) return {status:401 as const};
  if(!await reserveAttempt(email,trustedIp)) return {status:429 as const};
  const {rows}=await getPool().query("select id,password_hash,email_verified_at,disabled_at from private.customer_portal_accounts where email=$1",[email]);
  const account=rows[0];
  const candidate=account?.password_hash ?? await (dummyHash ??= hash("not-a-customer-password"));
  const valid=await verify(candidate,password);
  if(!valid || !account || !account.email_verified_at || account.disabled_at) return {status:401 as const};
  const session=await issueCustomerSession(account.id,account.password_hash);
  return session ? {status:200 as const,session} : {status:401 as const};
}
