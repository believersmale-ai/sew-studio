import { requireAccess } from "@/lib/role-access.guard";
import { studioDataAccess } from "@/lib/studio-data-access";
import { roundMoney,roundQuantity } from "@/lib/inventory-workflow";
export async function POST(_req:Request,{params}:{params:Promise<{id:string}>}){
 const auth=await requireAccess("assets","edit");if("error" in auth)return auth.error;
 const {ctx}=auth,{id}=await params;
 const policy=await studioDataAccess(ctx);
 if(!policy?.access("accra-runs").edit)return Response.json({error:"Market Run editing is not available for this account."},{status:403});
 try{
  return await ctx.db.withTransaction(async db=>{
   await db.run("select pg_advisory_xact_lock(hashtextextended('inventory-market-run:'||$1,0))",[ctx.shopId]);
   const item=(await db.run("select id,name,sku,quantity,reorder_level,unit,unit_cost,supplier from public.inventory_items where id=$1 and shop_id=$2 for update",[id,ctx.shopId]))[0];
   if(!item)return Response.json({error:"Stock item not found."},{status:404});
   if(Number(item.quantity)>Number(item.reorder_level))return Response.json({error:"This item is no longer low in stock."},{status:409});
   const existing=(await db.run(`select i.id,i.trip_id from public.accra_run_items i join public.accra_run_trips t on t.id=i.trip_id and t.shop_id=i.shop_id
       where i.shop_id=$1 and i.inventory_item_id=$2 and not i.obtained and t.status='Planned' limit 1`,[ctx.shopId,id]))[0];
   if(existing)return Response.json({alreadyAdded:true,tripId:existing.trip_id});
   let trip=(await db.run("select id from public.accra_run_trips where shop_id=$1 and status='Planned' order by trip_date desc,created_at desc limit 1 for update",[ctx.shopId]))[0];
   if(!trip)trip=(await db.run("insert into public.accra_run_trips(shop_id,shopper_id,status) values($1,$2,'Planned') returning id",[ctx.shopId,ctx.userId]))[0];
   // A threshold is a warning limit, not a purchase-order quantity.
   const gap=roundQuantity(Math.max(0,Number(item.reorder_level)-Number(item.quantity)));
   const description=`${item.name} · ${item.sku??"Stock item"} · buy more`.slice(0,200);
   await db.run(`insert into public.accra_run_items(shop_id,trip_id,description,supplier_name,planned_cost,inventory_item_id)
      values($1,$2,$3,$4,$5,$6)`,[ctx.shopId,trip.id,description,item.supplier??null,roundMoney(gap*Number(item.unit_cost)),id]);
   return Response.json({alreadyAdded:false,tripId:trip.id},{status:201});
  });
 }catch{return Response.json({error:"Could not add this item to Market Run."},{status:400});}
}
