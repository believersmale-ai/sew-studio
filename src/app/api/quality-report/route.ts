import {getTenant} from "@/lib/db/session";
import {getPool} from "@/lib/db/pool";
export async function GET(req:Request){
 const ctx=await getTenant();
 if(!ctx||!["madam","trainer"].includes(ctx.role))return Response.json({error:"Supervisor access required"},{status:403});
 const month=new URL(req.url).searchParams.get("month")||"";
 if(!/^20\d{2}-(0[1-9]|1[0-2])$/.test(month))return Response.json({error:"Invalid month"},{status:400});
 const {rows}=await getPool().query(`with ranked as (
 select q.order_id,q.outcome,q.created_at,o.assigned_staff_id,
 row_number() over(partition by q.order_id order by q.created_at,q.id) as attempt
 from private.order_quality_inspections q join public.orders o on o.id=q.order_id
 where o.shop_id=$1 and q.created_at < ($2::date + interval '1 month') at time zone 'UTC'
 ), period as (select * from ranked where created_at >= $2::date::timestamp at time zone 'UTC'),
 latest as (select distinct on(order_id) order_id,outcome,assigned_staff_id from period order by order_id,created_at desc,attempt desc)
 select l.assigned_staff_id as staff_id,coalesce(p.full_name,'Unassigned / unavailable') as staff_name,
 count(*)::int as inspected_orders,count(*) filter(where l.outcome='passed')::int as passed_orders,
 count(*) filter(where l.outcome='rework')::int as rework_orders,
 (select count(*)::int from period x where x.assigned_staff_id is not distinct from l.assigned_staff_id) as inspections,
 (select count(*)::int from period x where x.assigned_staff_id is not distinct from l.assigned_staff_id and x.outcome='passed') as passed_inspections,
 (select count(*)::int from period x where x.assigned_staff_id is not distinct from l.assigned_staff_id and x.attempt>1) as repeat_inspections
 from latest l left join public.profiles p on p.id=l.assigned_staff_id and p.shop_id=$1
 group by l.assigned_staff_id,p.full_name order by staff_name`,[ctx.shopId,month+"-01"]);
 return Response.json(rows,{headers:{"Cache-Control":"no-store"}});
}
