import {getSystemAdminSession} from "@/lib/db/session";
import {adminHasArea} from "@/lib/admin-access";
import {getPool} from "@/lib/db/pool";
const uuid=(v:unknown):v is string=>typeof v==="string"&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);
export async function GET(){
 const a=await getSystemAdminSession();
 if(!a||!adminHasArea(a,"academy"))return Response.json({error:"Forbidden"},{status:403});
 const {rows}=await getPool().query("select p.id,p.name,c.passing_percent,coalesce(c.enabled,false) as enabled,c.updated_at from public.training_programs p left join private.academy_certification_policies c on c.program_id=p.id order by p.name,p.id");
 return Response.json(rows,{headers:{"Cache-Control":"private, no-store"}});
}
export async function POST(req:Request){
 const a=await getSystemAdminSession();
 if(!a||!adminHasArea(a,"academy"))return Response.json({error:"Forbidden"},{status:403});
 if(req.headers.get("sec-fetch-site")==="cross-site"||!req.headers.get("content-type")?.startsWith("application/json"))return Response.json({error:"Invalid request"},{status:400});
 const b=await req.json().catch(()=>null);
 if(!b||!uuid(b.programId)||typeof b.enabled!=="boolean"||typeof b.passingPercent!=="number"||!Number.isFinite(b.passingPercent)||b.passingPercent<0||b.passingPercent>100)return Response.json({error:"Invalid certification policy"},{status:400});
 const {rows}=await getPool().query("insert into private.academy_certification_policies(program_id,passing_percent,enabled) select id,$2,$3 from public.training_programs where id=$1 on conflict(program_id) do update set passing_percent=excluded.passing_percent,enabled=excluded.enabled,updated_at=now() returning *",[b.programId,b.passingPercent,b.enabled]);
 return rows.length?Response.json(rows[0]):Response.json({error:"Programme not found"},{status:404});
}
