import {getTenant} from "@/lib/db/session";
import {getPool} from "@/lib/db/pool";
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export async function POST(req:Request){
 if(req.headers.get("sec-fetch-site")==="cross-site"||!req.headers.get("content-type")?.startsWith("application/json"))return Response.json({error:"Invalid request"},{status:403});
 const ctx=await getTenant();if(!ctx||ctx.role!=="madam")return Response.json({error:"Owner access required"},{status:403});
 const b=await req.json().catch(()=>null);
 if(!b||typeof b.movementId!=="string"||!uuid.test(b.movementId)||typeof b.expenseId!=="string"||!uuid.test(b.expenseId)||typeof b.reason!=="string"||!b.reason.trim()||b.reason.length>500)return Response.json({error:"Valid match and correction reason required"},{status:400});
 const {rowCount}=await getPool().query(`with changed as (
 update private.studio_resource_movements m set cash_expense_id=null
 from private.studio_resource_register r where r.id=m.resource_id and r.shop_id=$1 and m.id=$2 and m.cash_expense_id=$3 and m.action='payment' returning m.id
 ) insert into private.expense_unlink_audit(shop_id,movement_id,expense_id,actor_id,reason) select $1,id,$3,$4,$5 from changed`,[ctx.shopId,b.movementId,b.expenseId,ctx.userId,b.reason.trim()]);
 return rowCount?Response.json({ok:true}):Response.json({error:"Match changed or unavailable. Refresh and review."},{status:409});
}
