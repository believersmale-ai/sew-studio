import {getTenant} from "@/lib/db/session";
import {getPool} from "@/lib/db/pool";
type Params={params:Promise<{id:string}>};
export async function GET(_req:Request,{params}:Params){
 const ctx=await getTenant();if(!ctx||ctx.role!=="madam")return Response.json({error:"Owner access required"},{status:403});
 const {id}=await params;
 const {rows}=await getPool().query("select c.id,c.category,c.currency,c.amount,c.ghs_per_unit,round(c.amount*c.ghs_per_unit,2) as ghs_equivalent,c.reference,c.created_at from private.international_cost_records c join public.orders o on o.id=c.order_id where o.id::text=$1 and o.shop_id=$2 order by c.created_at desc,c.id desc limit 100",[id,ctx.shopId]);
 return Response.json(rows,{headers:{"Cache-Control":"no-store"}});
}
export async function POST(req:Request,{params}:Params){
 if(req.headers.get("sec-fetch-site")==="cross-site"||!req.headers.get("content-type")?.startsWith("application/json"))return Response.json({error:"Invalid request"},{status:403});
 const ctx=await getTenant();if(!ctx||ctx.role!=="madam")return Response.json({error:"Owner access required"},{status:403});
 const {id}=await params;const b=await req.json().catch(()=>null);
 if(!b||typeof b.id!=="string"||!/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(b.id)||!["shipping","customs","payment_fee","other"].includes(b.category)||typeof b.currency!=="string"||!/^[A-Z]{3}$/.test(b.currency)||typeof b.amount!=="string"||!/^\d{1,8}(\.\d{1,2})?$/.test(b.amount)||Number(b.amount)<=0||typeof b.rate!=="string"||!/^\d{1,6}(\.\d{1,8})?$/.test(b.rate)||Number(b.rate)<=0||(b.currency==="GHS"&&Number(b.rate)!==1)||typeof b.reference!=="string"||!b.reference.trim()||b.reference.length>500)return Response.json({error:"Valid cost, currency, exchange rate and reference required"},{status:400});
 const {rowCount}=await getPool().query("insert into private.international_cost_records(id,order_id,category,currency,amount,ghs_per_unit,reference,recorded_by) select $1,o.id,$2,$3,$4,$5,$6,$7 from public.orders o where o.id::text=$8 and o.shop_id=$9 on conflict(id) do nothing",[b.id,b.category,b.currency,b.amount,b.rate,b.reference.trim(),ctx.userId,id,ctx.shopId]);
 return rowCount?Response.json({ok:true},{status:201}):Response.json({error:"Record unavailable or already saved. Check history."},{status:409});
}
