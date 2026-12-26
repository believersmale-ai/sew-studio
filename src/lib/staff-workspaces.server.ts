import { getPool } from "./db/pool";
import { getPlanEntitlements } from "./plans";
import type { StaffWorkspaceResponse, WorkStatus, WorkspaceAccess } from "./staff-workspaces";

// No tenant switch: a manual staff link authorizes this narrow work list
// only. All queries match the authenticated ACCOUNT id (not a request value).
export async function listStaffWorkspaces(accountId:string, access:WorkspaceAccess, summaryOnly=false): Promise<StaffWorkspaceResponse> {
  const pool=getPool();
  const {rows:studios}=await pool.query(
    `select s.id,s.name,s.plan,s.trial_ends_at::text,s.subscription_ends_at,r.role
       from private.manual_staff_roster r
       join public.shops s on s.id=r.shop_id
       where r.account_id=$1 and r.removed_at is null and s.suspended_at is null
       order by s.name,s.id`,[accountId]
  );
  const visible=studios.flatMap(s=>{
    if(s.role!=="staff"&&s.role!=="trainer")return [];
    const role=s.role as "staff"|"trainer";
    return access[role].view ? [{id:String(s.id),name:String(s.name),role,canEdit:access[role].edit&&getPlanEntitlements(s.plan,s.trial_ends_at,new Date(),null,s.subscription_ends_at).canWrite("tasks")}] : [];
  });
  if(summaryOnly || !visible.length) return {studios:visible,tasks:[]};
  const {rows}=await pool.query(
    `select t.id,t.shop_id as "studioId",t.title,t.status,t.priority,t.due_date as "dueDate",t.notes,o.garment_design as garment
       from public.tasks t
       join private.manual_staff_roster r on r.id=t.manual_staff_id and r.shop_id=t.shop_id
       join public.shops s on s.id=t.shop_id
       left join public.orders o on o.id=t.order_id and o.shop_id=t.shop_id
       where r.account_id=$1 and r.removed_at is null and s.suspended_at is null
         and r.role=any($2::text[])
       order by t.due_date nulls last,t.created_at desc`,[accountId, Object.entries(access).filter(([,cell])=>cell.view).map(([role])=>role)]
  );
  // No customer identities, measurements, prices, finance, or grade data.
  const ids=new Set(visible.map(s=>s.id));
  return {studios:visible,tasks:rows.filter(t=>ids.has(t.studioId)).map(t=>({id:t.id,studioId:t.studioId,title:t.title,status:t.status,priority:t.priority,dueDate:t.dueDate?new Date(t.dueDate).toISOString():null,notes:t.notes,garment:t.garment}))};
}

export async function updateStaffWorkspaceTask(accountId:string, taskId:string, status:WorkStatus, access:WorkspaceAccess): Promise<"updated"|"not_found"|"view_only"> {
  const client=await getPool().connect();
  try {
    await client.query("begin");
    // Lock the assignment link and task so removal/reassignment is ordered
    // against this status update, not merely checked earlier in the request.
    const {rows}=await client.query(
      `select t.id,t.shop_id,r.id as roster_id,r.role,s.plan,s.trial_ends_at::text,s.subscription_ends_at
       from private.manual_staff_roster r
       join public.tasks t on t.manual_staff_id=r.id and t.shop_id=r.shop_id
       join public.shops s on s.id=r.shop_id
       where r.account_id=$1 and t.id=$2 and r.removed_at is null and s.suspended_at is null
       for update of r,t,s`,[accountId,taskId]
    );
    const row=rows[0];
    if(!row){await client.query("rollback");return "not_found";}
    if((row.role!=="staff"&&row.role!=="trainer")||!access[row.role as "staff"|"trainer"].view){await client.query("rollback");return "not_found";}
    if(!access[row.role as "staff"|"trainer"].edit||!getPlanEntitlements(row.plan,row.trial_ends_at,new Date(),null,row.subscription_ends_at).canWrite("tasks")){
      await client.query("rollback");return "view_only";
    }
    await client.query(
      "update public.tasks set status=$1 where id=$2 and shop_id=$3 and manual_staff_id=$4",
      [status,taskId,row.shop_id,row.roster_id]
    );
    await client.query("commit");
    return "updated";
  }catch(error){await client.query("rollback").catch(()=>{});throw error;}
  finally{client.release();}
}
