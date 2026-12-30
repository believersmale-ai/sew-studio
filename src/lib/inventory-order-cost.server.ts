import type {Executor} from "@/lib/db/query";
export async function trackedInventoryCost(db:Executor,shopId:string,orderId:string){
 const rows=await db.run(`select count(*)::int as count,count(*) filter(where unit_cost_at_movement is null)::int as unpriced,
   coalesce(round(sum(-quantity_delta*unit_cost_at_movement),2),0) as total
   from public.inventory_movements where shop_id=$1 and order_id=$2`,[shopId,orderId]);
 return {count:Number(rows[0]?.count??0),unpriced:Number(rows[0]?.unpriced??0),total:Number(rows[0]?.total??0)};
}
