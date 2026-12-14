import {getSystemAdminSession} from "@/lib/db/session";
import {getPool} from "@/lib/db/pool";
export async function GET(){
 const a=await getSystemAdminSession();if(!a?.isSuper)return Response.json({error:"Forbidden"},{status:403});
 const db=getPool();
 const {rows}=await db.query(`select to_char(paid_at at time zone 'UTC','YYYY-MM') as month, currency,plan,count(*)::int as payments,sum(amount_minor)::text as "amountMinor" from private.subscription_payments where paid_at>=date_trunc('month',now() at time zone 'UTC') at time zone 'UTC' - interval '11 months' and paid_at<=now() group by 1,2,3 order by 1 desc,2,3`);
 return Response.json(rows);
}
