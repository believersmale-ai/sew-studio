import { getTenant } from "@/lib/db/session";
import { studioDataAccess } from "@/lib/studio-data-access";
import { trackedInventoryCost } from "@/lib/inventory-order-cost.server";
export async function GET(_req:Request,{params}:{params:Promise<{id:string}>}){
 const ctx=await getTenant();if(!ctx)return Response.json({error:"Unauthorized"},{status:401});
 const policy=await studioDataAccess(ctx);
 if(!policy?.access("orders").view||!policy.orderMoney)return Response.json({error:"Costing access required."},{status:403});
 const {id}=await params;
 let query=ctx.db.from("orders").select("id").eq("id",id).eq("shop_id",ctx.shopId);
 if(!policy.allOrders)query=query.or(`assigned_staff_id.eq.${ctx.userId},assigned_staff_id.is.null`);
 const order=await query.maybeSingle();
 if(order.error)return Response.json({error:"Could not load order."},{status:500});
 if(!order.data)return Response.json({error:"Order not found"},{status:404});
 const [movements,tracked]=await Promise.all([
  ctx.db.from("inventory_movements").select("*").eq("shop_id",ctx.shopId).eq("order_id",id).order("created_at",{ascending:false}),
  trackedInventoryCost(ctx.db,ctx.shopId,id),
 ]);
 if(movements.error)return Response.json({error:"Could not load movements."},{status:500});
 const lines=movements.data??[],ids=[...new Set(lines.map(x=>x.item_id))];
 const items=ids.length?await ctx.db.from("inventory_items").select("id,name,unit").eq("shop_id",ctx.shopId).in("id",ids):null;
 if(items?.error)return Response.json({error:"Could not load stock items."},{status:500});
 const names=new Map<string,{name:string;unit:string}>((items?.data??[]).map(x=>[String(x.id),{name:String(x.name??"Stock item"),unit:String(x.unit??"")}]));
 const records=lines.map(x=>({id:x.id,itemId:x.item_id,name:names.get(x.item_id)?.name??"Stock item",unit:names.get(x.item_id)?.unit??"",type:x.movement_type,quantityDelta:Number(x.quantity_delta),unitCost:x.unit_cost_at_movement==null?null:Number(x.unit_cost_at_movement),costImpact:x.unit_cost_at_movement==null?null:-Number(x.quantity_delta)*Number(x.unit_cost_at_movement),note:x.note,createdAt:x.created_at}));
 return Response.json({lines:records,totalMaterialCost:tracked.total,unpriced:tracked.unpriced},{headers:{"Cache-Control":"private, no-store"}});
}
