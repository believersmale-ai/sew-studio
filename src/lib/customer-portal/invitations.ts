import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { getPool } from "@/lib/db/pool";
import { sendEmail } from "@/lib/mailer";
import { normalizeCustomerEmail } from "./credentials";

const digest=(s:string)=>createHash("sha256").update(s).digest("hex");

// Caller must authenticate the studio owner and enforce invitation rate limits.
export async function inviteStudioCustomer(shopId:string,customerId:string){
  const token=randomBytes(32).toString("base64url");
  const db=await getPool().connect();
  let email:string;
  try{
    await db.query("begin");
    const {rows}=await db.query(
      `select c.email from public.customers c join public.shops sh on sh.id=c.shop_id
       where c.id=$1 and c.shop_id=$2 and sh.suspended_at is null for update of c`,[customerId,shopId]);
    const normalized=normalizeCustomerEmail(rows[0]?.email??"");
    if(!normalized){await db.query("rollback");return false;}
    email=normalized;
    await db.query("update private.customer_portal_invitations set revoked_at=now() where customer_id=$1 and shop_id=$2 and accepted_at is null and revoked_at is null",[customerId,shopId]);
    await db.query("insert into private.customer_portal_invitations(customer_id,shop_id,invited_email,token_digest,expires_at) values($1,$2,$3,$4,now()+interval '48 hours')",[customerId,shopId,email,digest(token)]);
    await db.query("commit");
  }catch(error){await db.query("rollback").catch(()=>{});throw error;}
  finally{db.release();}
  return sendEmail({to:email,subject:"Your Sewsiness studio invitation",type:"customer-studio-invitation",body:"Sign in to your verified Sewsiness customer account and enter this studio invitation code within 48 hours.\n\n"+token+"\n\nOnly accept invitations from studios you recognise."});
}

export async function acceptStudioInvitation(sessionToken:string,invitationToken:string){
  if(!/^scp_[A-Za-z0-9_-]{43}$/.test(sessionToken)||! /^[A-Za-z0-9_-]{43}$/.test(invitationToken))return false;
  const result=await getPool().query(
    `with accepted as (
      update private.customer_portal_invitations i
      set accepted_at=now(),accepted_account_id=a.id
      from private.customer_portal_sessions s,private.customer_portal_accounts a,public.customers c,public.shops sh
      where s.token_digest=$1 and s.account_id=a.id and s.revoked_at is null and s.expires_at>now()
      and a.email_verified_at is not null and a.disabled_at is null and a.email=i.invited_email
      and i.token_digest=$2 and i.accepted_at is null and i.revoked_at is null and i.expires_at>now()
      and c.id=i.customer_id and c.shop_id=i.shop_id and lower(btrim(c.email))=i.invited_email
      and sh.id=i.shop_id and sh.suspended_at is null
      returning i.accepted_account_id,i.customer_id,i.shop_id
    )
    insert into private.customer_portal_grants(account_id,customer_id,shop_id)
    select accepted_account_id,customer_id,shop_id from accepted
    on conflict(account_id,customer_id,shop_id) do update set revoked_at=null,granted_at=now()
    returning account_id`,[digest(sessionToken),digest(invitationToken)]);
  return result.rowCount===1;
}
