import { getPool } from "@/lib/db/pool";
import { routePortalToken } from "@/lib/customer-portal-token";
import { privateJson } from "@/lib/private-response";
export const dynamic="force-dynamic";
const invalid=()=>privateJson({error:"Invalid or expired link"},404);
type Ctx={params:Promise<{token:string}>};
const authorized=`select c.id,c.shop_id from public.customers c join public.shops sh on sh.id=c.shop_id
 where c.portal_token=$1 and sh.suspended_at is null`;
const ownNotice=`n.shop_id=a.shop_id and n.customer_id=a.id
 and (n.order_id is null or exists(select 1 from public.orders o where o.id=n.order_id and o.shop_id=a.shop_id and o.customer_id=a.id))`;
export async function GET(req:Request,{params}:Ctx){
 const token=routePortalToken(req,(await params).token);if(!token)return invalid();
 try{
  const {rows}=await getPool().query(
   `with authorized as (${authorized})
    select (select coalesce(jsonb_agg(d order by d."createdAt" desc),'[]'::jsonb) from (
      select n.id,n.type,n.title,n.body,n.status_from as "statusFrom",n.status_to as "statusTo",n.read_at as "readAt",
       n.direction,n.channel,n.delivery_status as "deliveryStatus",n.sent_at as "sentAt",n.created_at as "createdAt",
       case when o.id is null then null else jsonb_build_object('id',o.id,'garmentDesign',o.garment_design) end as "order"
      from public.customer_notifications n left join public.orders o on o.id=n.order_id and o.shop_id=a.shop_id and o.customer_id=a.id
      where ${ownNotice} order by n.created_at desc limit 50
    ) d) as notifications from authorized a`,[token]);
  return rows.length?privateJson(rows[0].notifications):invalid();
 }catch{
  console.warn("[customer-portal] Notifications unavailable.");
  return privateJson({error:"Notifications temporarily unavailable."},503);
 }
}
export async function PATCH(req:Request,{params}:Ctx){
 if(req.headers.get("sec-fetch-site")==="cross-site") return privateJson({error:"Forbidden"},403);
 const token=routePortalToken(req,(await params).token);if(!token)return invalid();
 try{
  const {rows}=await getPool().query(`with authorized as (${authorized}), updated as (
    update public.customer_notifications n set read_at=now() from authorized a where ${ownNotice} and n.read_at is null returning n.id)
    select exists(select 1 from authorized) as allowed`,[token]);
  return rows[0]?.allowed?privateJson({ok:true}):invalid();
 }catch{
  console.warn("[customer-portal] Notification acknowledgement unavailable.");
  return privateJson({error:"Notifications temporarily unavailable."},503);
 }
}
