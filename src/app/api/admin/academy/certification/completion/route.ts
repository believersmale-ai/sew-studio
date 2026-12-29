import {getSystemAdminSession} from "@/lib/db/session";
import {adminHasArea} from "@/lib/admin-access";
import {getPool} from "@/lib/db/pool";
const uuid=(v:unknown):v is string=>typeof v==="string"&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);
export async function POST(req:Request){
 const a=await getSystemAdminSession();
 if(!a||!adminHasArea(a,"academy"))return Response.json({error:"Forbidden"},{status:403});
 if(req.headers.get("sec-fetch-site")==="cross-site"||!req.headers.get("content-type")?.startsWith("application/json"))return Response.json({error:"Invalid request"},{status:400});
 const b=await req.json().catch(()=>null);
 if(!b||!uuid(b.programId)||!uuid(b.traineeId)||typeof b.completed!=="boolean"||typeof b.practicalVerified!=="boolean"||typeof b.note!=="string"||!b.note.trim()||b.note.length>5000)return Response.json({error:"Invalid completion review"},{status:400});
 const {rows}=await getPool().query("insert into private.academy_completion_reviews(program_id,trainee_id,programme_completed,practical_competencies_verified,review_note) select p.id,u.id,$3,$4,$5 from public.training_programs p join public.profiles u on u.program_id=p.id and (p.shop_id is null or u.shop_id=p.shop_id) and u.role='trainee' where p.id=$1 and u.id=$2 on conflict(program_id,trainee_id) do update set programme_completed=excluded.programme_completed,practical_competencies_verified=excluded.practical_competencies_verified,review_note=excluded.review_note,reviewed_at=now() returning *",[b.programId,b.traineeId,b.completed,b.practicalVerified,b.note.trim()]);
 return rows.length?Response.json(rows[0]):Response.json({error:"Apprentice not enrolled in programme"},{status:404});
}
