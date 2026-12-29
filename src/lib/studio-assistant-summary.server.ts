import { getPool } from "@/lib/db/pool";
import type { TenantContext } from "@/lib/db/session";
import { defaultCell } from "@/lib/role-access";
import { getPlanEntitlements } from "@/lib/plans";
import { factMenu,windowFor,type Fact } from "@/lib/studio-assistant-dialogue";
import type { MenuKey } from "@/lib/menu-config";
import type { PoolClient } from "pg";

export class StudioSummaryDenied extends Error {}
export type PrepareAction="new-order"|"new-task"|"new-customer"|"measurement";
const writeMenu:Record<PrepareAction,MenuKey>={"new-order":"orders","new-task":"tasks","new-customer":"customers",measurement:"customers"};
export async function authorizeAssistant(db:PoolClient,ctx:TenantContext,key:MenuKey,write=false) {
 const result=await db.query(`select p.role,p.can_access_orders,s.plan,s.trial_ends_at,s.academy_paid_until,s.currency,
   coalesce(m.enabled,true) as menu_enabled,a.can_view,a.can_edit
   from public.profiles p join public.shops s on s.id=p.shop_id
   join public.studio_memberships sm on sm.user_id=p.id and sm.shop_id=s.id
   left join public.system_menu_settings m on m.menu_key=$4
   left join public.system_role_access a on a.role=p.role and a.menu_key=$4
   where p.id=$1 and p.shop_id=$2 and p.role=$3 and p.is_active=true and sm.status='active' and sm.role=p.role and s.suspended_at is null`,[ctx.userId,ctx.shopId,ctx.role,key]);
 const r=result.rows[0];
 if(!r||!r.menu_enabled)throw new StudioSummaryDenied();
 const role=ctx.role,view=role==="madam"||(r.can_view??defaultCell(role,key).view);
 const edit=role==="madam"||(r.can_edit??defaultCell(role,key).edit);
 if(!view||(role==="trainee"&&key==="orders"&&!r.can_access_orders)||(key==="payments"&&role!=="madam"))throw new StudioSummaryDenied();
 // Preparation initially owner-only, even if another role could manually open forms.
 if(write&&(role!=="madam"||!edit||!getPlanEntitlements(r.plan,r.trial_ends_at?new Date(r.trial_ends_at).toISOString():null,new Date(),r.academy_paid_until?new Date(r.academy_paid_until).toISOString():null).canWrite(key)))throw new StudioSummaryDenied();
 return r;
}
async function readOnly<T>(fn:(db:PoolClient)=>Promise<T>):Promise<T>{
 const db=await getPool().connect();
 try{await db.query("BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY");await db.query("SET LOCAL TIME ZONE 'UTC'");await db.query("SET LOCAL statement_timeout = '4s'");const r=await fn(db);await db.query("COMMIT");return r;}catch(e){await db.query("ROLLBACK").catch(()=>{});throw e;}finally{db.release();}
}
export async function prepareAssistant(ctx:TenantContext,action:PrepareAction){
 return readOnly(async db=>{await authorizeAssistant(db,ctx,writeMenu[action],true);return {allowed:true};});
}
export async function studioFact(ctx:TenantContext,fact:Fact,now=new Date()) {
 return readOnly(async db=>{
  const auth=await authorizeAssistant(db,ctx,factMenu(fact.topic));
  const {from,to}=windowFor(fact.period,now);
  // Only fixed enum-selected SQL and bound dates/identity. No names, records, or free-text.
  // Mirror order route's owner/trainer full shop and staff/trainee own/unassigned scope.
  const whereDate=(column:string)=>`(${column} is not null and ($3::date is null or ${column}::date >= $3::date) and ${column}::date < $4::date)`;
  const orderScope="($2::text in ('madam','trainer') or o.assigned_staff_id=$5 or o.assigned_staff_id is null)";
  let sql:string;
  switch(fact.topic){
   case "orders":
    sql=`select count(*)::int as count from public.orders o where o.shop_id=$1 and ${orderScope} and o.status not in ('Completed','Collected/Delivered') and ${whereDate("o.delivery_date")}`;break;
   case "tasks":
    sql=`select count(*)::int as count from public.tasks t where t.shop_id=$1 and ($2::text='madam' or t.staff_id=$5 or ($2::text='trainer' and exists(select 1 from public.profiles p where p.id=t.staff_id and p.shop_id=$1 and p.role='trainee' and p.mentor_id=$5))) and t.status<>'Done' and ${whereDate("t.due_date")}`;break;
   case "fittings":
    sql=`select count(*)::int as count from public.fittings f join public.orders o on o.id=f.order_id where o.shop_id=$1 and ${orderScope} and f.status='Scheduled' and ${whereDate("f.date")}`;break;
   case "receipts":
    // An owner can read aggregate recorded receipts only, never balances or profit inferred from incomplete data.
    sql=`select count(*)::int as count,coalesce(sum(p.amount),0)::text as amount from public.payments p join public.orders o on o.id=p.order_id where o.shop_id=$1 and $2::text='madam' and $5::uuid is not null and ${whereDate("p.date")}`;break;
  }
  const row=(await db.query(sql,[ctx.shopId,ctx.role,from,to,ctx.userId])).rows[0];
  if(!row||!Number.isSafeInteger(row.count)||row.count<0)throw Error("Unavailable");
  const amount=Number(row.amount);if(fact.topic==="receipts"&&!Number.isFinite(amount))throw Error("Unavailable");
  return {count:row.count,...(fact.topic==="receipts"?{amount,currency:String(auth.currency||"GHS").slice(0,3)}:{}),asOf:now.toISOString()};
 });
}
