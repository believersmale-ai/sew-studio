import {createHash} from "node:crypto";
import type {PoolClient} from "pg";
import {getPool} from "@/lib/db/pool";
import type {TenantContext} from "@/lib/db/session";
import {CUSTOMER_NOTICE_VERSION, currentNoticeAllowsMarketing, marketingPurposes, type CustomerPrivacyReceipt,type CustomerPrivacyState,type CustomerPrivacySubmission,type CustomerPrivacyPurpose} from "@/lib/customer-privacy-policy";

type Actor = Pick<TenantContext,"userId"|"shopId"|"role">;
type Customer = {email_present:boolean; phone_present:boolean; whatsapp_present:boolean};
// Recheck all authorization against the active legacy studio and membership,
// including a disabled profile, suspended studio or banned user, after route auth.
// Lock the customer row while recording to serialize contact changes and receipts.
const scopedCustomer = `SELECT c.id,
  nullif(btrim(c.email),'') is not null as email_present,
  nullif(btrim(c.phone),'') is not null as phone_present,
  nullif(btrim(c.whatsapp),'') is not null as whatsapp_present
  FROM public.customers c
  JOIN public.studio_memberships m ON m.shop_id=c.shop_id
  JOIN public.profiles p ON p.id=m.user_id AND p.shop_id=m.shop_id AND p.role=m.role
  JOIN public.shops s ON s.id=m.shop_id
  JOIN auth.users u ON u.id=m.user_id
  WHERE c.id::text=$1 AND c.shop_id=$2 AND m.user_id=$3 AND m.role='madam'
  AND m.status='active' AND p.is_active AND s.suspended_at IS NULL
  AND (u.banned_until IS NULL OR u.banned_until<=now())`;
export function customerPrivacyScope(ctx:Actor,customerId:string) {
  return createHash("sha256").update(`customer-privacy:${ctx.userId}:${ctx.shopId}:${customerId}`).digest("hex");
}
async function state(db:PoolClient,ctx:Actor,customerId:string,c:Customer):Promise<CustomerPrivacyState> {
  const {rows}=await db.query(`SELECT DISTINCT ON (purpose) purpose,revision,decision,evidence,notice_version,recorded_at
    FROM private.customer_privacy_receipts WHERE customer_id=$1 AND shop_id=$2
    ORDER BY purpose,sequence DESC`,[customerId,ctx.shopId]);
  const values:Partial<Record<CustomerPrivacyPurpose,CustomerPrivacyReceipt>>={};
  for(const row of rows)values[row.purpose as CustomerPrivacyPurpose]={
    revision:row.revision,decision:row.decision,evidence:row.evidence,noticeVersion:row.notice_version,recordedAt:new Date(row.recorded_at).toISOString(),
  };
  return {scope:customerPrivacyScope(ctx,customerId),noticeVersion:CUSTOMER_NOTICE_VERSION,
    notice:values.notice??null,
    contacts:{email_marketing:c.email_present,sms_marketing:c.phone_present,whatsapp_marketing:c.whatsapp_present},
    marketing:{email_marketing:values.email_marketing??null,sms_marketing:values.sms_marketing??null,whatsapp_marketing:values.whatsapp_marketing??null}};
}
async function lockedCustomer(db:PoolClient,ctx:Actor,customerId:string) {
  if(ctx.role!=="madam")return null;
  return (await db.query<Customer>(scopedCustomer+" FOR UPDATE OF c FOR SHARE OF m,p,s,u",[customerId,ctx.shopId,ctx.userId])).rows[0]??null;
}
export async function getCustomerPrivacy(ctx:Actor,customerId:string) {
  const db=await getPool().connect();
  try {
    await db.query("BEGIN");
    const customer=await lockedCustomer(db,ctx,customerId);
    const result=customer?await state(db,ctx,customerId,customer):null;
    await db.query("COMMIT");return result;
  }catch(e){await db.query("ROLLBACK");throw e;}finally{db.release();}
}
export async function recordCustomerPrivacy(ctx:Actor,customerId:string,value:CustomerPrivacySubmission):Promise<"missing"|"conflict"|"ineligible"|CustomerPrivacyState> {
  if(value.scope!==customerPrivacyScope(ctx,customerId))return "conflict";
  const db=await getPool().connect();
  try{
    await db.query("BEGIN");
    const customer=await lockedCustomer(db,ctx,customerId);
    if(!customer){await db.query("ROLLBACK");return "missing";}
    const initial=await state(db,ctx,customerId,customer);
    const current=value.action==="record-notice"?initial.notice:initial.marketing[value.purpose];
    if((current?.revision??null)!==value.expectedRevision){await db.query("ROLLBACK");return "conflict";}
    if(value.action==="grant-marketing"&&(!currentNoticeAllowsMarketing(initial.notice)||initial.notice?.revision!==value.noticeRevision||!initial.contacts[value.purpose])){
      await db.query("ROLLBACK");return "ineligible";
    }
    const purpose=value.action==="record-notice"?"notice":value.purpose;
    const decision=value.action==="record-notice"?"recorded":value.action==="grant-marketing"?"granted":"withdrawn";
    const evidence=value.action==="record-notice"?value.authority:value.action==="grant-marketing"?value.evidence:"withdrawal_report";
    await db.query(`INSERT INTO private.customer_privacy_receipts(customer_id,shop_id,actor_id,purpose,decision,evidence,notice_version)
      VALUES($1,$2,$3,$4,$5,$6,$7)`,[customerId,ctx.shopId,ctx.userId,purpose,decision,evidence,CUSTOMER_NOTICE_VERSION]);
    // Every new notice revision invalidates old marketing permission. In
    // particular a previously adult customer later identified as dependent
    // must never become eligible again just by recording another notice.
    if(purpose==="notice"){
      for(const channel of marketingPurposes)if(initial.marketing[channel]?.decision==="granted"){
        await db.query(`INSERT INTO private.customer_privacy_receipts(customer_id,shop_id,purpose,decision,evidence,notice_version)
          VALUES($1,$2,$3,'invalidated','identity_change',$4)`,[customerId,ctx.shopId,channel,CUSTOMER_NOTICE_VERSION]);
      }
    }
    const result=await state(db,ctx,customerId,customer);
    await db.query("COMMIT");return result;
  }catch(e){await db.query("ROLLBACK");throw e;}finally{db.release();}
}
