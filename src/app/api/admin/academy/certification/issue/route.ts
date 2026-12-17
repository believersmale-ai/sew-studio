import {getSystemAdminSession} from "@/lib/db/session";
import {adminHasArea} from "@/lib/admin-access";
import {getPool} from "@/lib/db/pool";
const uuid=(v:unknown):v is string=>typeof v==="string"&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);
export async function POST(req:Request){
 const admin=await getSystemAdminSession();
 if(!admin||!adminHasArea(admin,"academy"))return Response.json({error:"Forbidden"},{status:403});
 if(req.headers.get("sec-fetch-site")==="cross-site"||!req.headers.get("content-type")?.startsWith("application/json"))return Response.json({error:"Invalid request"},{status:400});
 const b=await req.json().catch(()=>null);
 if(!b||!uuid(b.programId)||!uuid(b.traineeId)||b.confirm!==true)return Response.json({error:"Explicit issuance confirmation required"},{status:400});
 const {rows}=await getPool().query(`insert into private.academy_certificates(program_id,trainee_id,issued_by,recipient_name,programme_title)
 select p.id,u.id,$3,u.full_name,p.name
 from public.training_programs p
 join public.profiles u on u.program_id=p.id and (p.shop_id is null or u.shop_id=p.shop_id) and u.role='trainee'
 join private.academy_certification_policies c on c.program_id=p.id and c.enabled
 join private.academy_completion_reviews v on v.program_id=p.id and v.trainee_id=u.id and v.programme_completed and v.practical_competencies_verified
 where p.id=$1 and u.id=$2
 and not exists(select 1 from private.academy_certificates previous where previous.program_id=p.id and previous.trainee_id=u.id)
 and exists(select 1 from private.academy_assessments a where a.program_id=p.id)
 and not exists(select 1 from private.academy_assessments a where a.program_id=p.id and not exists(select 1 from private.academy_assessment_results r where r.assessment_id=a.id and r.trainee_id=u.id and r.published_at is not null and r.score between 0 and a.max_score and r.score*100>=a.max_score*c.passing_percent))
 on conflict do nothing returning id,verification_code,issued_at`,[b.programId,b.traineeId,admin.adminId]);
 return rows.length?Response.json(rows[0],{status:201,headers:{"Cache-Control":"private, no-store"}}):Response.json({error:"Requirements not met or certificate history exists; use the registry replacement process for revoked awards"},{status:409});
}
