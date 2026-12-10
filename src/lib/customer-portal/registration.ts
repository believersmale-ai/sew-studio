import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { hash } from "@node-rs/argon2";
import { getPool } from "@/lib/db/pool";
import { sendEmail } from "@/lib/mailer";
import { normalizeCustomerEmail } from "./credentials";

const digest = (s: string) => createHash("sha256").update(s).digest("hex");

// Only invoke from a rate-limited registration endpoint. The email recipient
// chooses their own password AFTER proving control of the mailbox.
export async function beginCustomerRegistration(emailInput: string) {
  const email = normalizeCustomerEmail(emailInput);
  if (!email) return;
  const token = randomBytes(32).toString("base64url");
  const placeholder = await hash(randomBytes(32).toString("base64url"));
  const result = await getPool().query(
    `with account as (
       insert into private.customer_portal_accounts(email,password_hash)
       values ($1,$2) on conflict(email) do update set email=excluded.email
       where customer_portal_accounts.email_verified_at is null and customer_portal_accounts.disabled_at is null
       returning id
     )
     insert into private.customer_portal_verification(account_id,token_digest,expires_at)
     select id,$3,now()+interval '30 minutes' from account
     on conflict(account_id) do update set token_digest=excluded.token_digest,expires_at=excluded.expires_at
     returning account_id`,[email,placeholder,digest(token)]
  );
  if(result.rowCount!==1) return;
  await sendEmail({to:email,subject:"Verify your Sewsiness customer account",type:"customer-verification",
    body:"Complete your customer registration using this verification code. It expires in 30 minutes.\n\n"+token+"\n\nIf you did not request this, ignore this email."});
}

// Rate-limit the public redemption endpoint before invoking this function.
export async function completeCustomerRegistration(token: string,password: string) {
  if(!/^[A-Za-z0-9_-]{43}$/.test(token)||password.length<12||password.length>128) return false;
  const passwordHash=await hash(password);
  const db=await getPool().connect();
  try {
    await db.query("begin");
    const {rows}=await db.query(
      `select a.id from private.customer_portal_accounts a
       join private.customer_portal_verification v on v.account_id=a.id
       where v.token_digest=$1 and v.expires_at>now() and a.email_verified_at is null and a.disabled_at is null
       for update of a`,[digest(token)]);
    if(rows.length!==1){await db.query("rollback");return false;}
    const consumed=await db.query("delete from private.customer_portal_verification where account_id=$1 and token_digest=$2 and expires_at>now() returning account_id",[rows[0].id,digest(token)]);
    if(consumed.rowCount!==1){await db.query("rollback");return false;}
    await db.query("update private.customer_portal_accounts set password_hash=$2,email_verified_at=now() where id=$1",[rows[0].id,passwordHash]);
    await db.query("commit");return true;
  } catch(error){await db.query("rollback").catch(()=>{});throw error;}
  finally{db.release();}
}
