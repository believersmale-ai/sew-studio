import {getTenant} from "@/lib/db/session";
import {getPool} from "@/lib/db/pool";
type Params={params:Promise<{id:string}>};
const uuid=(v:unknown):v is string=>typeof v==="string"&&/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(v);
const money=(v:unknown):v is string=>typeof v==="string"&&/^\d{1,8}(\.\d{1,2})?$/.test(v);
const rate=(v:unknown):v is string=>typeof v==="string"&&/^\d{1,6}(\.\d{1,8})?$/.test(v)&&Number(v)>0;
const currency=(v:unknown):v is string=>typeof v==="string"&&/^[A-Z]{3}$/.test(v);
export async function GET(_req:Request,{params}:Params){
 const ctx=await getTenant();if(!ctx||ctx.role!=="madam")return Response.json({error:"Owner access required"},{status:403});
 const {id}=await params;
 const {rows}=await getPool().query(`select q.*,coalesce(p.paid,0)::text as paid,(q.amount-coalesce(p.paid,0))::text as outstanding,coalesce(p.net,0)::text as net,coalesce(p.fx,0)::text as fx,coalesce(p.fees,0)::text as fees,coalesce(p.history,'[]'::jsonb) as history from private.international_quotes q join public.orders o on o.id=q.order_id left join lateral (select sum(r.amount) paid,sum(round(r.amount*r.rate,2)-r.fee) net,sum(round(r.amount*r.rate,2)-round(r.amount*q.rate,2)) fx,sum(r.fee) fees,jsonb_agg(jsonb_build_object('id',r.id,'amount',r.amount::text,'rate',r.rate::text,'fee',r.fee::text,'reference',r.reference,'created_at',r.created_at) order by r.created_at desc) history from private.international_receipts r where r.quote_id=q.id) p on true where o.id::text=$1 and o.shop_id=$2 order by q.created_at desc limit 100`,[id,ctx.shopId]);
 return Response.json(rows,{headers:{"Cache-Control":"no-store"}});
}
export async function POST(req:Request,{params}:Params){
 if(req.headers.get("sec-fetch-site")==="cross-site"||!req.headers.get("content-type")?.startsWith("application/json"))return Response.json({error:"Invalid request"},{status:403});
 const ctx=await getTenant();if(!ctx||ctx.role!=="madam")return Response.json({error:"Owner access required"},{status:403});
 const {id}=await params;const b=await req.json().catch(()=>null);
 if(!b||!uuid(b.id)||!money(b.amount)||Number(b.amount)<=0||!rate(b.rate)||typeof b.reference!=="string"||!b.reference.trim()||b.reference.length>500)return Response.json({error:"Invalid amount, rate or reference"},{status:400});
 if(b.action==="quote"){
 if(!currency(b.currency)||!currency(b.base)||(b.currency===b.base&&Number(b.rate)!==1))return Response.json({error:"Invalid currencies or rate"},{status:400});
 const {rowCount}=await getPool().query("insert into private.international_quotes(id,order_id,currency,base_currency,amount,rate,reference,recorded_by) select $1,o.id,$2,$3,$4,$5,$6,$7 from public.orders o where o.id::text=$8 and o.shop_id=$9 on conflict(id) do nothing",[b.id,b.currency,b.base,b.amount,b.rate,b.reference.trim(),ctx.userId,id,ctx.shopId]);
 return rowCount?Response.json({ok:true},{status:201}):Response.json({error:"Record unavailable or already saved"},{status:409});
 }
 if(b.action!=="receipt"||!uuid(b.quoteId)||!money(b.fee))return Response.json({error:"Invalid receipt"},{status:400});
 const db=await getPool().connect();
 try{await db.query("begin");
 const {rows}=await db.query("select q.id,q.currency,q.base_currency from private.international_quotes q join public.orders o on o.id=q.order_id where q.id=$1 and o.id::text=$2 and o.shop_id=$3 for update of q",[b.quoteId,id,ctx.shopId]);
 if(!rows.length||(rows[0].currency===rows[0].base_currency&&Number(b.rate)!==1)){await db.query("rollback");return Response.json({error:"Quotation unavailable or invalid rate"},{status:409});}
 const result=await db.query("insert into private.international_receipts(id,quote_id,amount,rate,fee,reference,recorded_by) select $1,q.id,$2,$3,$4,$5,$6 from private.international_quotes q where q.id=$7 and $2::numeric+coalesce((select sum(amount) from private.international_receipts where quote_id=q.id),0)<=q.amount and $4::numeric<=round($2::numeric*$3::numeric,2) on conflict(id) do nothing",[b.id,b.amount,b.rate,b.fee,b.reference.trim(),ctx.userId,b.quoteId]);
 await db.query("commit");return result.rowCount?Response.json({ok:true},{status:201}):Response.json({error:"Receipt exceeds balance, invalid fee or already recorded. Refresh history."},{status:409});
 }catch(e){await db.query("rollback");throw e;}finally{db.release();}
}
