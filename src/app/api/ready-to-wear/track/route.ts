import { enforceShopRateLimit } from "@/lib/ready-to-wear-rate-limit";
import { getPool } from "@/lib/db/pool";
import { unstartedExpiryCondition } from "@/lib/ready-to-wear-reservation";
import { privateJson,privateResponseHeaders } from "@/lib/private-response";
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export async function POST(req:Request){
 const b=await req.json().catch(()=>null);
 const id=typeof b?.orderId==="string"?b.orderId:"";
 const phone=typeof b?.phone==="string"?b.phone.trim():"";
 if(!uuid.test(id)||phone.length<7||phone.length>30)return privateJson({error:"Valid order number and phone required"},400);
 // A leaked valid order UUID cannot be used to spray unbounded guessed phone
 // numbers; the existing per-phone protection remains in place too.
 for(const limit of [{scope:"track-order",max:20,seconds:3600,identity:id},{scope:"track",max:20,seconds:3600,identity:phone}]){
  const limited=await enforceShopRateLimit(req,limit);
  if(limited){for(const [k,v] of Object.entries(privateResponseHeaders))limited.headers.set(k,v);return limited;}
 }
 try{
  const {rows}=await getPool().query(`select o.id,o.status,o.payment_status,o.payment_method,coalesce((${unstartedExpiryCondition}),false) as reservation_expired,case when o.payment_reference is null and o.payment_init_started_at is null then o.reservation_expires_at end as reservation_expires_at,o.created_at,o.paid_at,o.dispatched_at,o.delivered_at,o.courier,o.tracking_number,o.quantity,o.total,p.title,v.size,v.color from public.rtw_orders o join public.rtw_products p on p.id=o.product_id and p.shop_id=o.shop_id join public.rtw_variants v on v.id=o.variant_id and v.product_id=p.id where o.id=$1 and o.customer_phone=$2`,[id,phone]);
  if(!rows.length)return privateJson({error:"Order not found. Check your order number and phone."},404);
  return privateJson(rows[0]);
 }catch{
  console.warn("[rtw] Tracking unavailable.");
  return privateJson({error:"Tracking temporarily unavailable."},503);
 }
}
