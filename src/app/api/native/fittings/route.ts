import {verifyNativeAccess} from "@/lib/native/authorization";
import {NativeRequestClient} from "@/lib/native/request-client";
import {nativeHeaders,nativeOriginAllowed,nativePreflight,readNativeJson} from "@/lib/native/http";
import {studioDataAccess} from "@/lib/studio-data-access";
export const dynamic="force-dynamic";export const OPTIONS=nativePreflight;
export async function POST(request:Request){
 const headers=nativeHeaders(request),reply=(body:object,status:number)=>Response.json(body,{status,headers});
 if(process.env.SEW_NATIVE_AUTH_ENABLED!=="1")return reply({error:"Unavailable"},404);
 if(!nativeOriginAllowed(request))return reply({error:"Forbidden"},403);
 try{
  const authorization=request.headers.get("authorization"),identity=await verifyNativeAccess(authorization);
  if(!identity)return reply({error:"Unauthorized"},401);
  const policy=await studioDataAccess(identity);if(!policy?.access("fittings").view)return reply({error:"Forbidden"},403);
  const input=await readNativeJson(request);if(!input.ok)return reply({error:"Invalid request"},input.status);
  const offset=input.body.offset??0,range=input.body.range??"upcoming";
  if(typeof offset!=="number"||!Number.isSafeInteger(offset)||offset<0||offset>100000||(range!=="upcoming"&&range!=="past"))return reply({error:"Invalid filter"},400);
  // Only minimal schedule data, never notes/contact/measurements/finance.
  const rows=await new NativeRequestClient(authorization).run(
   `select f.id,f.date,f.status,o.garment_design,c.name as customer_name
    from public.fittings f join public.orders o on o.id=f.order_id
    join public.customers c on c.id=o.customer_id and c.shop_id=o.shop_id
    where o.shop_id=$1 and ($2::boolean or o.assigned_staff_id=$3 or o.assigned_staff_id is null)
    and (case when $4='upcoming' then f.date>=now() else f.date<now() end)
    order by case when $4='upcoming' then f.date end asc,case when $4='past' then f.date end desc,f.id limit 51 offset $5`,
   [identity.shopId,policy.allOrders,identity.userId,range,offset]);
  return reply({fittings:rows.slice(0,50),nextOffset:rows.length>50?offset+50:null},200);
 }catch{return reply({error:"Service unavailable"},503);}
}
