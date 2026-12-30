import { getTenant } from "@/lib/db/session";
import { studioDataAccess } from "@/lib/studio-data-access";
export async function GET(){
 const ctx=await getTenant();if(!ctx)return Response.json({error:"Unauthorized"},{status:401});
 const policy=await studioDataAccess(ctx);if(!policy?.access("orders").view||!policy.orderMoney)return Response.json({error:"Costing access required."},{status:403});
 const rows=await ctx.db.run(`select m.order_id,coalesce(round(sum(-m.quantity_delta*m.unit_cost_at_movement),2),0) as total,
      count(*) filter(where m.unit_cost_at_movement is null)::int as unpriced
    from public.inventory_movements m join public.orders o on m.order_id=o.id and m.shop_id=o.shop_id
    where m.shop_id=$1 and ($2::boolean or o.assigned_staff_id=$3 or o.assigned_staff_id is null)
    group by m.order_id`,[ctx.shopId,policy.allOrders,ctx.userId]);
 return Response.json(rows.map(r=>({orderId:r.order_id,total:Number(r.total),unpriced:Number(r.unpriced)})),{headers:{"Cache-Control":"private, no-store"}});
}
