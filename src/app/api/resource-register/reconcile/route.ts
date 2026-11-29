import {getTenant} from "@/lib/db/session";
import {getPool} from "@/lib/db/pool";
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export async function GET(req:Request){
 const ctx=await getTenant();if(!ctx||ctx.role!=="madam")return Response.json({error:"Owner access required"},{status:403});
 const id=new URL(req.url).searchParams.get("movementId")||"";
 if(!uuid.test(id))return Response.json({error:"Invalid movement"},{status:400});
 const {rows}=await getPool().query(`select e.id,e.description,e.spent_on::text,e.amount::text,e.currency from private.studio_resource_movements m join private.studio_resource_register r on r.id=m.resource_id join private.studio_cash_expenses e on e.shop_id=r.shop_id and e.amount=m.quantity and e.currency=r.unit where r.shop_id=$1 and m.id=$2 and m.action='payment' and m.cash_expense_id is null and not exists(select 1 from private.studio_resource_movements x where x.cash_expense_id=e.id) order by e.spent_on desc,e.id limit 100`,[ctx.shopId,id]);
 return Response.json(rows,{headers:{"Cache-Control":"no-store"}});
}
export async function POST(req:Request){
 if(req.headers.get("sec-fetch-site")==="cross-site"||!req.headers.get("content-type")?.startsWith("application/json"))return Response.json({error:"Invalid request"},{status:403});
 const ctx=await getTenant();if(!ctx||ctx.role!=="madam")return Response.json({error:"Owner access required"},{status:403});
 const b=await req.json().catch(()=>null);
 if(!b||typeof b.movementId!=="string"||!uuid.test(b.movementId)||typeof b.expenseId!=="string"||!uuid.test(b.expenseId))return Response.json({error:"Invalid match"},{status:400});
 try{
 const {rowCount}=await getPool().query(`update private.studio_resource_movements m set cash_expense_id=e.id from private.studio_resource_register r,private.studio_cash_expenses e where m.resource_id=r.id and r.shop_id=$1 and e.shop_id=$1 and m.id=$2 and e.id=$3 and m.action='payment' and (m.cash_expense_id is null or m.cash_expense_id=e.id) and e.amount=m.quantity and e.currency=r.unit and not exists(select 1 from private.studio_resource_movements x where x.cash_expense_id=e.id and x.id<>m.id)`,[ctx.shopId,b.movementId,b.expenseId]);
 return rowCount?Response.json({ok:true}):Response.json({error:"Expense unavailable, already linked, or amount/currency differs"},{status:409});
 }catch(e){if((e as {code?:string}).code==="23505")return Response.json({error:"Expense already linked"},{status:409});throw e;}
}
