import { requireAccess } from "@/lib/role-access.guard";
import { isInvitationOriginAllowed } from "@/lib/invitation-origin";
import { uuid, DESIGN_STATUSES } from "@/lib/design-planner";
import { copyConfirmedMeasurementSet } from "@/lib/design-measurements";
import { serializeMeasurementSet } from "@/lib/db/serializers";
import { parseDesignRequest } from "@/lib/design-planner.server";

export const dynamic="force-dynamic";
const json=(body:unknown,status=200)=>Response.json(body,{status,headers:{"Cache-Control":"private, no-store"}});
const columns='id,revision,linked_order_id as "linkedOrderId",updated_at as "updatedAt",document';
const summary='id,revision,linked_order_id as "linkedOrderId",updated_at as "updatedAt",document - array[\'fabric\',\'reference\'] as document, (document->>\'fabric\' is not null) as "hasFabric"';

async function owner(mode:"view"|"edit"){
 const auth=await requireAccess("orders",mode);
 if(!auth.ctx)return {error:json({error:"Studio access required."},auth.error.status)} as const;
 if(auth.ctx.role!=="madam")return {error:json({error:"Studio owner access required."},403)} as const;
 return {ctx:auth.ctx} as const;
}

export async function GET(req:Request){
 const auth=await owner("view");if(!auth.ctx)return auth.error;
 const {db,shopId,userId}=auth.ctx;
 const url=new URL(req.url),id=url.searchParams.get("id"),asset=url.searchParams.get("asset");
 try{
  // The signed-in owner can select a saved customer measurement set even
  // before any order is created; no training role can call this route.
  const searchCustomers=url.searchParams.get("measurementCustomers");
  const customerId=url.searchParams.get("measurementCustomer"),setId=url.searchParams.get("measurementSet");
  if(searchCustomers!==null){
   const q=searchCustomers.trim().slice(0,80);
   const rows=await db.run("select id,name from public.customers where shop_id=$1 and name ilike $2 order by name,id limit 30",[shopId,"%"+q+"%"]);
   return json({studioId:shopId,customers:rows});
  }
  if(customerId!==null){
   if(!uuid.safeParse(customerId).success||setId!==null&&!uuid.safeParse(setId).success)return json({error:"Customer or measurement set not found."},404);
   const customer=await db.run("select id,name from public.customers where shop_id=$1 and id=$2",[shopId,customerId]);
   if(!customer[0])return json({error:"Customer not found."},404);
   if(setId!==null){
    const rows=await db.run("select m.* from public.measurement_sets m join public.customers c on c.id=m.customer_id and c.shop_id=m.shop_id where m.shop_id=$1 and m.customer_id=$2 and m.id=$3 and m.status='Confirmed'",[shopId,customerId,setId]);
    if(!rows[0])return json({error:"Confirmed measurement set not found."},404);
    return json({studioId:shopId,...copyConfirmedMeasurementSet(serializeMeasurementSet(rows[0])),dateTaken:rows[0].date_taken,setName:rows[0].set_name,customerApproval:rows[0].customer_approval});
   }
   const rows=await db.run(`select id,set_name as "setName",garment_type as "garmentType",date_taken as "dateTaken",customer_approval as "customerApproval" from public.measurement_sets where shop_id=$1 and customer_id=$2 and status='Confirmed' order by date_taken desc,id desc limit 100`,[shopId,customerId]);
   return json({studioId:shopId,customer:customer[0],sets:rows});
  }
  const orderMeasurements=url.searchParams.get("orderMeasurements");
  if(orderMeasurements){
   if(!uuid.safeParse(orderMeasurements).success)return json({error:"Order not found."},404);
   const rows=await db.run(`select m.* from public.orders o join public.measurement_sets m on m.customer_id=o.customer_id and m.shop_id=o.shop_id where o.id=$1 and o.shop_id=$2 and m.status='Confirmed' order by m.date_taken desc,m.id desc limit 1`,[orderMeasurements,shopId]);
   if(!rows[0])return json({error:"No confirmed measurements are available for this order."},404);
   return json({studioId:shopId,...copyConfirmedMeasurementSet(serializeMeasurementSet(rows[0])),dateTaken:rows[0].date_taken});
  }
  if(id){
   if(!uuid.safeParse(id).success)return json({error:"Design not found."},404);
   if(asset){
    if(asset!=="fabric"&&asset!=="reference")return json({error:"Image not found."},404);
    const rows=await db.run("select document->>$4 as image from public.studio_design_plans where shop_id=$1 and owner_id=$2 and id=$3",[shopId,userId,id,asset]);
    const image=rows[0]?.image;
    if(typeof image!=="string"||!image.startsWith("data:image/jpeg;base64,"))return json({error:"Image not found."},404);
    return new Response(new Uint8Array(Buffer.from(image.slice(23),"base64")),{headers:{"Content-Type":"image/jpeg","Cache-Control":"private,no-store","X-Content-Type-Options":"nosniff"}});
   }
   const rows=await db.run("select "+columns+" from public.studio_design_plans where shop_id=$1 and owner_id=$2 and id=$3",[shopId,userId,id]);
   return rows[0]?json({studioId:shopId,design:rows[0]}):json({error:"Design not found."},404);
  }
  const query=(url.searchParams.get("q")??"").trim().slice(0,100);
  const status=url.searchParams.get("status")??"all",garment=(url.searchParams.get("garment")??"all").slice(0,24);
  if(status!=="all"&&!DESIGN_STATUSES.some(v=>v===status))return json({error:"Invalid design status."},400);
  const page=Math.min(10000,Math.max(0,Math.floor(Number(url.searchParams.get("page"))||0)));
  const args=[shopId,userId,"%"+query+"%",garment,status];
  const base=" where shop_id=$1 and owner_id=$2 and document->>'title' ilike $3 and ($4='all' or document->>'garment'=$4)";
  const [rows,counts]=await Promise.all([
   db.run("select "+summary+" from public.studio_design_plans"+base+" and ($5='all' or document->>'status'=$5) order by updated_at desc,id desc limit 13 offset $6",[...args,page*12]),
   db.run("select document->>'status' as status,count(*)::int as count from public.studio_design_plans"+base+" group by 1",args.slice(0,4))
  ]);
  return json({studioId:shopId,designs:rows.slice(0,12),hasMore:rows.length>12,counts});
 }catch{return json({error:"Design planner is temporarily unavailable."},503);}
}

export async function PUT(req:Request){
 const auth=await owner("edit");if(!auth.ctx)return auth.error;
 if(!isInvitationOriginAllowed(req))return json({error:"Request must originate from Sewsiness."},403);
 const {db,shopId,userId}=auth.ctx;
 const draft=await parseDesignRequest(req,async(id,revision)=>{
  const rows=await db.run("select document->>'fabric' as fabric,document->>'reference' as reference from public.studio_design_plans where shop_id=$1 and owner_id=$2 and id=$3 and revision=$4",[shopId,userId,id,revision]);
  return rows[0]?{fabric:typeof rows[0].fabric==="string"?rows[0].fabric:null,reference:typeof rows[0].reference==="string"?rows[0].reference:null}:null;
 });
 if(!draft)return json({error:"Invalid or oversized design. Try simplifying the sketch or picture."},400);
 if(draft.studioId!==shopId)return json({error:"Active studio changed. Reopen your design."},409);
 try{
  if(draft.linkedOrderId){
   const match=await db.run("select id from public.orders where shop_id=$1 and id=$2",[shopId,draft.linkedOrderId]);
   if(!match.length)return json({error:"Choose an order from this studio."},400);
  }
  if(draft.document.planning?.customerId){
   const match=await db.run("select id from public.customers where shop_id=$1 and id=$2",[shopId,draft.document.planning.customerId]);
   if(!match.length)return json({error:"Choose a customer from this studio."},400);
  }
  const args=[shopId,userId,draft.id,draft.linkedOrderId,JSON.stringify(draft.document)];
  const rows=draft.revision===null
   ?await db.run("insert into public.studio_design_plans(shop_id,owner_id,id,linked_order_id,document) values($1,$2,$3,$4,$5::jsonb) on conflict(id) do nothing returning "+columns,args)
   :await db.run("update public.studio_design_plans set linked_order_id=$4,document=$5::jsonb,revision=gen_random_uuid(),updated_at=now() where shop_id=$1 and owner_id=$2 and id=$3 and revision=$6 returning "+columns,[...args,draft.revision]);
  return rows.length?json({studioId:shopId,design:rows[0]}):json({error:"This design was changed or saved elsewhere. Reload before saving."},409);
 }catch{return json({error:"Could not save the design. No order was changed."},503);}
}
