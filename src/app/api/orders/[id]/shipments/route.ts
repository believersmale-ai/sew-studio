import {getTenant} from "@/lib/db/session";
import {getPool} from "@/lib/db/pool";
type Params={params:Promise<{id:string}>};
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const valid=(v:unknown,n:number):v is string=>typeof v==="string"&&v.trim().length>0&&v.length<=n;
export async function GET(_req:Request,{params}:Params){
 const ctx=await getTenant();if(!ctx||ctx.role!=="madam")return Response.json({error:"Owner access required"},{status:403});
 const {id}=await params;
 const {rows}=await getPool().query("select s.id,s.courier,s.tracking_reference,s.destination_country,s.created_at,coalesce((select jsonb_agg(jsonb_build_object('id',e.id,'status',e.status,'note',e.note,'created_at',e.created_at) order by e.created_at desc,e.id desc) from (select * from private.bespoke_shipment_events where shipment_id=s.id order by created_at desc,id desc limit 100) e),'[]'::jsonb) as events from private.bespoke_shipments s join public.orders o on o.id=s.order_id where o.id::text=$1 and o.shop_id=$2 order by s.created_at desc limit 100",[id,ctx.shopId]);
 return Response.json(rows,{headers:{"Cache-Control":"no-store"}});
}
export async function POST(req:Request,{params}:Params){
 if(req.headers.get("sec-fetch-site")==="cross-site"||!req.headers.get("content-type")?.startsWith("application/json"))return Response.json({error:"Invalid request"},{status:403});
 const ctx=await getTenant();if(!ctx||ctx.role!=="madam")return Response.json({error:"Owner access required"},{status:403});
 const {id}=await params;const b=await req.json().catch(()=>null);
 if(!b||typeof b.id!=="string"||!uuid.test(b.id))return Response.json({error:"Invalid record"},{status:400});
 let count:number|null;
 if(b.action==="create"){
 if(!valid(b.courier,120)||!valid(b.tracking,200)||!valid(b.country,100))return Response.json({error:"Courier, reference and country required"},{status:400});
 const result=await getPool().query("insert into private.bespoke_shipments(id,order_id,courier,tracking_reference,destination_country,created_by) select $1,o.id,$2,$3,$4,$5 from public.orders o where o.id::text=$6 and o.shop_id=$7 on conflict(id) do nothing",[b.id,b.courier.trim(),b.tracking.trim(),b.country.trim(),ctx.userId,id,ctx.shopId]);count=result.rowCount;
 }else if(b.action==="event"){
 if(typeof b.shipmentId!=="string"||!uuid.test(b.shipmentId)||!["prepared","dispatched","in_transit","customs","delivered","exception","returned"].includes(b.status)||!valid(b.note,1000))return Response.json({error:"Shipment status and evidence note required"},{status:400});
 const result=await getPool().query("insert into private.bespoke_shipment_events(id,shipment_id,status,note,recorded_by) select $1,s.id,$2,$3,$4 from private.bespoke_shipments s join public.orders o on o.id=s.order_id where s.id=$5 and o.id::text=$6 and o.shop_id=$7 on conflict(id) do nothing",[b.id,b.status,b.note.trim(),ctx.userId,b.shipmentId,id,ctx.shopId]);count=result.rowCount;
 }else return Response.json({error:"Invalid action"},{status:400});
 return count?Response.json({ok:true},{status:201}):Response.json({error:"Record unavailable or already saved. Refresh history."},{status:409});
}
