import { getTenant } from "@/lib/db/session";
import { getPool } from "@/lib/db/pool";
import { effectiveAccess } from "@/lib/role-access.server";
import { isInvitationOriginAllowed } from "@/lib/invitation-origin";
import { isRosterId } from "@/lib/manual-staff";
import { isWorkStatus } from "@/lib/staff-workspaces";
import { listStaffWorkspaces, updateStaffWorkspaceTask } from "@/lib/staff-workspaces.server";

const headers={"Cache-Control":"no-store"};
async function staffAccess() {
  const {rows}=await getPool().query("select enabled from public.system_menu_settings where menu_key='tasks'");
  return rows[0]?.enabled===false ? {view:false,edit:false}:effectiveAccess("staff","tasks");
}
export async function GET(req:Request) {
  const ctx=await getTenant();
  if(!ctx)return Response.json({error:"Unauthorized"},{status:401,headers});
  try {
    const access=await staffAccess();
    if(!access.view)return Response.json({error:"Staff task access is unavailable."},{status:403,headers});
    return Response.json(await listStaffWorkspaces(ctx.userId,access.edit,new URL(req.url).searchParams.get("summary")==="1"),{headers});
  }catch(error){console.error("[staff-workspaces/list]",error);return Response.json({error:"Unable to load other studios."},{status:500,headers});}
}
export async function PATCH(req:Request) {
  if(!isInvitationOriginAllowed(req))return Response.json({error:"Invalid origin"},{status:403,headers});
  const ctx=await getTenant();
  if(!ctx)return Response.json({error:"Unauthorized"},{status:401,headers});
  const body=await req.json().catch(()=>null);
  if(!body||typeof body!=="object"||Array.isArray(body)||Object.keys(body).some(k=>k!=="id"&&k!=="status")||!isRosterId(body.id)||!isWorkStatus(body.status))
    return Response.json({error:"Only a valid task status may be changed."},{status:400,headers});
  try {
    const access=await staffAccess();
    if(!access.view||!access.edit)return Response.json({error:"Staff task updates are unavailable."},{status:403,headers});
    const result=await updateStaffWorkspaceTask(ctx.userId,body.id,body.status);
    if(result==="not_found")return Response.json({error:"Assigned task not found."},{status:404,headers});
    if(result==="view_only")return Response.json({error:"This studio is view-only."},{status:403,headers});
    return Response.json({ok:true},{headers});
  }catch(error){console.error("[staff-workspaces/update]",error);return Response.json({error:"Unable to update the task."},{status:500,headers});}
}
