import {verifyNativeAccess} from "@/lib/native/authorization";
import {NativeRequestClient} from "@/lib/native/request-client";
import {nativeHeaders,nativeOriginAllowed,nativePreflight,readNativeJson} from "@/lib/native/http";
import {studioDataAccess} from "@/lib/studio-data-access";
import {productionBoardStage} from "@/lib/production-stages";
export const dynamic="force-dynamic";export const OPTIONS=nativePreflight;
export async function POST(request:Request){
 const headers=nativeHeaders(request),reply=(body:object,status:number)=>Response.json(body,{status,headers});
 if(process.env.SEW_NATIVE_AUTH_ENABLED!=="1")return reply({error:"Unavailable"},404);
 if(!nativeOriginAllowed(request))return reply({error:"Forbidden"},403);
 try{
  const authorization=request.headers.get("authorization"),identity=await verifyNativeAccess(authorization);
  if(!identity)return reply({error:"Unauthorized"},401);
  const policy=await studioDataAccess(identity);if(!policy?.access("board").view)return reply({error:"Forbidden"},403);
  const input=await readNativeJson(request);if(!input.ok)return reply({error:"Invalid request"},input.status);
  const offset=input.body.offset??0,search=input.body.search??"";
  if(typeof offset!=="number"||!Number.isSafeInteger(offset)||offset<0||offset>100000||typeof search!=="string"||search.length>100)return reply({error:"Invalid filter"},400);
  const rows=await new NativeRequestClient(authorization).run(
   `select o.id,o.garment_design,o.status,o.production_stage,o.priority,o.delivery_date,c.name as customer_name
    from public.orders o join public.customers c on c.id=o.customer_id and c.shop_id=o.shop_id
    where o.shop_id=$1 and ($2::boolean or o.assigned_staff_id=$3 or o.assigned_staff_id is null)
    and (strpos(lower(coalesce(o.garment_design,'')),lower($4))>0 or strpos(lower(c.name),lower($4))>0)
    order by o.delivery_date asc nulls last,o.created_at desc,o.id limit 51 offset $5`,
   [identity.shopId,policy.allOrders,identity.userId,search.trim(),offset]);
  return reply({orders:rows.slice(0,50).map(row=>({...row,board_stage:productionBoardStage({status:row.status,productionStage:row.production_stage})})),nextOffset:rows.length>50?offset+50:null},200);
 }catch{return reply({error:"Service unavailable"},503);}
}
