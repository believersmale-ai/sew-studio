import {getTenant} from "@/lib/db/session";
import {getPool} from "@/lib/db/pool";
type Params={params:Promise<{id:string}>};
const uuid=(v:unknown):v is string=>typeof v==="string"&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);
export async function GET(_req:Request,{params}:Params){
 const ctx=await getTenant();if(!ctx||ctx.role!=="madam")return Response.json({error:"Owner access required"},{status:403});
 const {id}=await params;
 const {rows}=await getPool().query(`select r.id,r.reference,q.base_currency,round(r.amount*r.rate,2)::text as gross,m.payment_id,m.evidence,m.confirmed_amount::text,m.confirmed_currency,coalesce((select jsonb_agg(jsonb_build_object('id',p.id,'amount',p.amount::text,'date',p.date,'note',p.note)) from public.payments p where p.order_id=o.id and p.amount=round(r.amount*r.rate,2) and not exists(select 1 from private.international_receipt_matches x where x.payment_id=p.id)),'[]'::jsonb) candidates from private.international_receipts r join private.international_quotes q on q.id=r.quote_id join public.orders o on o.id=q.order_id left join private.international_receipt_matches m on m.receipt_id=r.id where o.id::text=$1 and o.shop_id=$2 order by r.created_at desc limit 100`,[id,ctx.shopId]);
 return Response.json(rows,{headers:{"Cache-Control":"no-store"}});
}
export async function POST(req:Request,{params}:Params){
 if(req.headers.get("sec-fetch-site")==="cross-site"||!req.headers.get("content-type")?.startsWith("application/json"))return Response.json({error:"Invalid request"},{status:403});
 const ctx=await getTenant();if(!ctx||ctx.role!=="madam")return Response.json({error:"Owner access required"},{status:403});
 const {id}=await params;const b=await req.json().catch(()=>null);
 if(!b||!uuid(b.receiptId)||!uuid(b.paymentId)||typeof b.currency!=="string"||!/^[A-Z]{3}$/.test(b.currency)||b.confirmed!==true||typeof b.evidence!=="string"||!b.evidence.trim()||b.evidence.length>500)return Response.json({error:"Confirm currency and provide matching evidence"},{status:400});
 const {rowCount}=await getPool().query(`insert into private.international_receipt_matches(receipt_id,payment_id,confirmed_currency,confirmed_amount,matched_by,evidence) select r.id,p.id,q.base_currency,p.amount,$5,$6 from private.international_receipts r join private.international_quotes q on q.id=r.quote_id join public.orders o on o.id=q.order_id join public.payments p on p.order_id=o.id where o.id::text=$1 and o.shop_id=$2 and r.id=$3 and p.id=$4 and q.base_currency=$7 and p.amount=round(r.amount*r.rate,2) on conflict do nothing`,[id,ctx.shopId,b.receiptId,b.paymentId,ctx.userId,b.evidence.trim(),b.currency]);
 return rowCount?Response.json({ok:true},{status:201}):Response.json({error:"No matching unlinked receipt and payment. Refresh history."},{status:409});
}
