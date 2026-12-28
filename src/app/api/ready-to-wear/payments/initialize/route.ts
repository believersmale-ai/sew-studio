import { enforceShopRateLimit } from "@/lib/ready-to-wear-rate-limit";
import { getPool } from "@/lib/db/pool";
import { paymentConfiguration, paystackRequest } from "@/lib/ready-to-wear-paystack";
import { validCheckoutUrl } from "@/lib/ready-to-wear-reservation";
import { privateJson, privateResponseHeaders } from "@/lib/private-response";
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export async function POST(req:Request){
 const body=await req.json().catch(()=>({})),id=String(body?.orderId??"");
 if(!uuid.test(id))return privateJson({error:"Invalid order"},400);
 const phone=String(body.phone??"").trim();
 if(phone.length<7||phone.length>30)return privateJson({error:"Order phone is required"},400);
 for(const limit of [{scope:"paystack-init-order",max:12,seconds:3600,identity:id},{scope:"paystack-init:"+id,max:8,seconds:3600,identity:phone}]){const limited=await enforceShopRateLimit(req,limit);if(limited){for(const [key,value] of Object.entries(privateResponseHeaders))limited.headers.set(key,value);return limited;}}
 const origin=process.env.NEXT_PUBLIC_APP_URL;
 if(!origin||!/^https:\/\//.test(origin))return privateJson({error:"Secure payment callback URL not configured"},503);
 const pool=getPool();
 try{
  if(!(await paymentConfiguration()).enabled)return privateJson({error:"Online payments are not enabled"},503);
  // Commit one claim before any external call. A timeout/crash is uncertain
  // and cannot be safely retried, released, or duplicated.
  const claimed=await pool.query(`update public.rtw_orders set
   payment_reference='rtw_'||id::text,payment_init_started_at=now(),
   payment_status='Pending verification',updated_at=now()
   where id=$1 and customer_phone=$2 and payment_method='paystack'
   and status='Pending payment' and payment_status='Unpaid'
   and payment_reference is null and payment_init_started_at is null
   and reservation_released_at is null and (reservation_expires_at is null or reservation_expires_at>now())
   and customer_email is not null and total>=1 returning id,customer_email,total,payment_reference`,[id,phone]);
  if(claimed.rowCount!==1){
   const {rows}=await pool.query(`select status,payment_status,payment_checkout_url,
     payment_init_started_at,payment_reference,reservation_expires_at<=now() as reservation_expired
     from public.rtw_orders where id=$1 and customer_phone=$2 and payment_method='paystack'`,[id,phone]);
   const o=rows[0];
   if(!o)return privateJson({error:"Order not found"},404);
   if(o.status==="Pending payment"&&o.payment_status==="Pending verification"&&validCheckoutUrl(o.payment_checkout_url))return privateJson({authorizationUrl:o.payment_checkout_url},200);
   if(o.status==="Pending payment"&&o.payment_status==="Pending verification")return privateJson({error:"Payment may already be starting or awaiting verification. Keep the order reference and contact the atelier if checkout does not open."},409);
   return privateJson({error:o.reservation_expired?"Reservation expired. Check current availability before ordering again.":"Order cannot be paid"},409);
  }
  const o=claimed.rows[0],reference=o.payment_reference,amount=Math.round(Number(o.total)*100);
  if(!Number.isSafeInteger(amount)||amount<100)return privateJson({error:"Invalid payment amount"},409);
  const data=await paystackRequest("/transaction/initialize",{method:"POST",body:JSON.stringify({email:o.customer_email,amount,currency:"GHS",reference,callback_url:`${origin.replace(/\/$/,"")}/ready-to-wear/payment?reference=${encodeURIComponent(reference)}`,metadata:{rtw_order_id:id}})});
  if(!validCheckoutUrl(data.authorization_url)||data.reference!==reference)throw Error("Invalid payment initialization result");
  const saved=await pool.query(`update public.rtw_orders set payment_checkout_url=$3,updated_at=now()
    where id=$1 and payment_reference=$2 and status='Pending payment' and payment_status='Pending verification'
    and payment_checkout_url is null`,[id,reference,data.authorization_url]);
  if(saved.rowCount!==1)return privateJson({error:"Payment status changed. Check your existing order before retrying."},409);
  return privateJson({authorizationUrl:data.authorization_url},200);
 }catch{return privateJson({error:"Payment initialization unavailable. Keep the existing order reference; do not place it again."},502)}
}
