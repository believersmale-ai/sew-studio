import { requireAccess } from "@/lib/role-access.guard";
import { studioDataAccess } from "@/lib/studio-data-access";
import { eligibleInventoryOrder, isInventoryFabric, stockCountDelta, weightedReceiptCost } from "@/lib/inventory-workflow";
const precision=(v:number)=>Math.abs(v*1000-Math.round(v*1000))<0.00001;
const positive=(v:unknown)=>typeof v==="number"&&Number.isFinite(v)&&v>0&&v<=100000000&&precision(v);
const count=(v:unknown)=>typeof v==="number"&&Number.isFinite(v)&&v>=0&&v<=100000000&&precision(v);
const uuid=(v:unknown)=>typeof v==="string"&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v)?v:null;
export async function POST(req:Request,{params}:{params:Promise<{id:string}>}){
 const auth=await requireAccess("assets","edit");if("error" in auth)return auth.error;
 const {ctx}=auth,{id}=await params,b=await req.json().catch(()=>({}));
 const type=String(b.type??"");
 if(!["receive","issue","return","adjustment","stocktake"].includes(type))return Response.json({error:"Invalid movement type."},{status:400});
 const requestId=uuid(b.requestId);if(b.requestId&&!requestId)return Response.json({error:"Invalid movement attempt."},{status:400});
 const qty=b.quantity, note=String(b.note??"").trim().slice(0,500),orderId=uuid(b.orderId),reversal=uuid(b.reversalOf);
 if(b.orderId&&!orderId||b.reversalOf&&!reversal)return Response.json({error:"Invalid order or return reference."},{status:400});
 if(type==="stocktake"?!count(b.expectedQuantity)||!count(b.countedQuantity):type==="adjustment"?typeof qty!=="number"||!Number.isFinite(qty)||qty===0||Math.abs(qty)>100000000||!precision(qty):!positive(qty))
  return Response.json({error:"Enter a valid quantity."},{status:400});
 if((type==="adjustment"||type==="stocktake")&&!note)return Response.json({error:"Add a reason for the stock correction."},{status:400});
 if(orderId&&!["issue","return"].includes(type)||reversal&&(type!=="return"||!orderId)||type==="return"&&orderId&&!reversal)
  return Response.json({error:"Select the original stock issue for an order return."},{status:400});
 if(type==="receive"&&b.receiptUnitCost!==undefined&&(!count(b.receiptUnitCost)||b.receiptUnitCost>10000000))return Response.json({error:"Enter a valid receipt unit cost."},{status:400});
 const policy=orderId?await studioDataAccess(ctx):null;
 if(orderId&&!policy?.access("orders").view)return Response.json({error:"You do not have permission to link production orders."},{status:403});
 try{
  return await ctx.db.withTransaction(async db=>{
   const items=await db.run("select id,quantity,unit_cost,category from public.inventory_items where id=$1 and shop_id=$2 for update",[id,ctx.shopId]);
   const item=items[0];if(!item)return Response.json({error:"Stock item not found."},{status:404});
   if(requestId){
    const previous=(await db.run("select id,order_id,item_id,movement_type,note,quantity_delta,unit_cost_at_movement,reversal_of,stocktake_expected,stocktake_counted from public.inventory_movements where id=$1 and shop_id=$2",[requestId,ctx.shopId]))[0];
    if(previous)return previous.item_id===id&&previous.order_id===orderId&&previous.movement_type===(type==="stocktake"?"adjustment":type)&&previous.note===(note||null)&&previous.reversal_of===reversal&&
    (type==="stocktake"?Number(previous.stocktake_expected)===b.expectedQuantity&&Number(previous.stocktake_counted)===b.countedQuantity:Number(previous.quantity_delta)===(type==="issue"?-qty:qty))&&
    (type!=="receive"||b.receiptUnitCost===undefined||Number(previous.unit_cost_at_movement)===b.receiptUnitCost)?Response.json({ok:true,recovered:true}):Response.json({error:"This movement attempt has already been used."},{status:409});
   }
   const before=Number(item.quantity),oldCost=Number(item.unit_cost);
   if(orderId){
    // Lock the order until the stock movement commits; status and final-cost
    // reconciliation can no longer change between eligibility check and write.
    const orders=await db.run("select id,status,assigned_staff_id,customer_supplied_fabric from public.orders where id=$1 and shop_id=$2 for update",[orderId,ctx.shopId]);
    const order=orders[0];
    if(!order||!policy!.allOrders&&order.assigned_staff_id!==null&&order.assigned_staff_id!==ctx.userId)return Response.json({error:"Order not found in this studio."},{status:404});
    if(!eligibleInventoryOrder(order.status))return Response.json({error:"Select an active production order, not an enquiry, quote or completed order."},{status:409});
    if(type==="issue"&&isInventoryFabric(item.category)&&(order.customer_supplied_fabric===true||order.customer_supplied_fabric==null&&b.studioOwnedMaterial!==true))
     return Response.json({error:"Customer-supplied fabric must not use studio stock. Confirm studio ownership for an older order."},{status:409});
   }
   if(type==="stocktake"&&before!==b.expectedQuantity)return Response.json({error:"Stock changed after you opened the count. Refresh and recount before confirming."},{status:409});
   const delta=type==="issue"?-qty:type==="stocktake"?stockCountDelta(before,b.countedQuantity):qty;
   if(delta===0)return Response.json({ok:true,unchanged:true});
   if(before+delta<0)return Response.json({error:"Insufficient stock."},{status:409});
   let snapshot=oldCost;
   if(type==="receive")snapshot=Number(b.receiptUnitCost??oldCost);
   if(type==="return"&&orderId){
    const rows=await db.run(`select m.id,m.quantity_delta,m.unit_cost_at_movement,
      coalesce((select sum(r.quantity_delta) from public.inventory_movements r where r.reversal_of=m.id and r.shop_id=m.shop_id),0) as returned,
      (select coalesce(sum(-r.quantity_delta),0) from public.inventory_movements r where r.shop_id=m.shop_id and r.order_id=m.order_id and r.item_id=m.item_id) as remaining
     from public.inventory_movements m where m.id=$1 and m.shop_id=$2 and m.order_id=$3 and m.item_id=$4 and m.movement_type='issue'`,[reversal,ctx.shopId,orderId,id]);
    const issue=rows[0];
    if(!issue||issue.unit_cost_at_movement===null||delta>-Number(issue.quantity_delta)-Number(issue.returned)||delta>Number(issue.remaining))
     return Response.json({error:"Return quantity exceeds the remaining original issue."},{status:409});
    snapshot=Number(issue.unit_cost_at_movement);
   }
   const {error}=await db.from("inventory_movements").insert({
    ...(requestId?{id:requestId}:{}),shop_id:ctx.shopId,item_id:id,movement_type:type==="stocktake"?"adjustment":type,quantity_delta:delta,order_id:orderId,
    unit_cost_at_movement:snapshot,reversal_of:reversal,recorded_by:ctx.userId,note:note||null,
    stocktake_expected:type==="stocktake"?before:null,stocktake_counted:type==="stocktake"?b.countedQuantity:null,
   });
   if(error)throw error;
   if(type==="receive"||type==="return"){
    const average=weightedReceiptCost(before,oldCost,delta,snapshot);
    const {error:costError}=await db.from("inventory_items").update({unit_cost:average}).eq("id",id).eq("shop_id",ctx.shopId);
    if(costError)throw costError;
   }
   return Response.json({ok:true},{status:201});
  });
 }catch{return Response.json({error:"Could not record stock movement. No change was saved."},{status:400});}
}

export async function GET(req:Request,{params}:{params:Promise<{id:string}>}){
 const auth=await requireAccess("assets","view");if("error" in auth)return auth.error;
 const {ctx}=auth,{id}=await params,orderId=uuid(new URL(req.url).searchParams.get("orderId"));
 const policy=await studioDataAccess(ctx);
 if(!orderId||!policy?.access("orders").view)return Response.json({error:"Choose an authorized production order."},{status:403});
 const orders=await ctx.db.run("select id,assigned_staff_id,status from public.orders where id=$1 and shop_id=$2",[orderId,ctx.shopId]);
 const order=orders[0];if(!order||!eligibleInventoryOrder(order.status)||!policy.allOrders&&order.assigned_staff_id!==null&&order.assigned_staff_id!==ctx.userId)return Response.json({error:"Order not found."},{status:404});
 const rows=await ctx.db.run(`select m.id,m.created_at,
    least(-m.quantity_delta-coalesce((select sum(r.quantity_delta) from public.inventory_movements r where r.reversal_of=m.id and r.shop_id=m.shop_id),0),
      (select coalesce(sum(-r.quantity_delta),0) from public.inventory_movements r where r.shop_id=m.shop_id and r.order_id=m.order_id and r.item_id=m.item_id)) as available
    from public.inventory_movements m where m.shop_id=$1 and m.item_id=$2 and m.order_id=$3 and m.movement_type='issue' and m.unit_cost_at_movement is not null order by m.created_at desc`,[ctx.shopId,id,orderId]);
 return Response.json(rows.filter(x=>Number(x.available)>0).map(x=>({id:x.id,date:x.created_at,available:Number(x.available)})),{headers:{"Cache-Control":"private, no-store"}});
}
