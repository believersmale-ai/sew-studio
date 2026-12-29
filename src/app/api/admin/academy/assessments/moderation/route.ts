import {getSystemAdminSession} from "@/lib/db/session";
import {adminHasArea} from "@/lib/admin-access";
import {getPool} from "@/lib/db/pool";
import {audit} from "@/lib/academy/admin";
const uuid=(v:unknown):v is string=>typeof v==="string"&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);
export async function GET(){
 const a=await getSystemAdminSession();
 if(!a||!adminHasArea(a,"academy_assessor"))return Response.json({error:"Forbidden"},{status:403});
 const {rows}=await getPool().query("select r.assessment_id,r.trainee_id,r.submission,r.score,r.feedback,r.graded_at,a.title,a.max_score,u.full_name,p.name as programme,exists(select 1 from private.academy_assessment_evidence e where e.assessment_id=r.assessment_id and e.trainee_id=r.trainee_id) as has_evidence,coalesce((select jsonb_agg(jsonb_build_object('id',h.id,'score',h.score,'feedback',h.feedback,'graded_at',h.graded_at,'correction_note',h.correction_note,'returned_at',h.returned_at) order by h.returned_at desc) from private.academy_grade_revisions h where h.assessment_id=r.assessment_id and h.trainee_id=r.trainee_id),'[]'::jsonb) as revisions from private.academy_assessment_results r join private.academy_assessments a on a.id=r.assessment_id join public.training_programs p on p.id=a.program_id join public.profiles u on u.id=r.trainee_id where a.requires_moderation and r.graded_at is not null and r.published_at is null order by r.graded_at");
 return Response.json(rows,{headers:{"Cache-Control":"private, no-store"}});
}
export async function POST(req:Request){
 const a=await getSystemAdminSession();
 if(!a||!adminHasArea(a,"academy_assessor"))return Response.json({error:"Forbidden"},{status:403});
 if(req.headers.get("sec-fetch-site")==="cross-site"||!req.headers.get("content-type")?.startsWith("application/json"))return Response.json({error:"Invalid request"},{status:400});
 const b=await req.json().catch(()=>null);
 if(!b||!uuid(b.assessmentId)||!uuid(b.traineeId)||typeof b.note!=="string"||b.note.length>5000)return Response.json({error:"Invalid moderation request"},{status:400});
 if(b.action==="return"){if(!b.note.trim())return Response.json({error:"Correction instructions required"},{status:400});const result=await getPool().query("with target as (select r.* from private.academy_assessment_results r join private.academy_assessments a on a.id=r.assessment_id where a.requires_moderation and r.assessment_id=$1 and r.trainee_id=$2 and r.graded_at is not null and r.published_at is null and r.score is not null for update of r), archived as (insert into private.academy_grade_revisions(assessment_id,trainee_id,score,feedback,graded_by,graded_at,correction_note) select assessment_id,trainee_id,score,feedback,graded_by,graded_at,$3 from target returning assessment_id,trainee_id) update private.academy_assessment_results r set score=null,feedback=null,graded_by=null,graded_at=null,correction_requested_at=now(),correction_note=$3 from archived h where r.assessment_id=h.assessment_id and r.trainee_id=h.trainee_id returning r.assessment_id",[b.assessmentId,b.traineeId,b.note.trim()]);if(result.rowCount)await audit(a.adminId,"assessment.grade.returned",{assessmentId:b.assessmentId,traineeId:b.traineeId});return result.rowCount?Response.json({ok:true}):Response.json({error:"Result unavailable or already published"},{status:409});}if(b.action!==undefined&&b.action!=="approve")return Response.json({error:"Invalid action"},{status:400});
 const result=await getPool().query("update private.academy_assessment_results r set moderated_at=now(),moderation_note=$3,published_at=now() from private.academy_assessments a where a.id=r.assessment_id and a.requires_moderation and r.assessment_id=$1 and r.trainee_id=$2 and r.graded_at is not null and r.published_at is null and r.score between 0 and a.max_score returning r.assessment_id",[b.assessmentId,b.traineeId,b.note.trim()]);
 if(result.rowCount)await audit(a.adminId,"assessment.grade.approved",{assessmentId:b.assessmentId,traineeId:b.traineeId});
 return result.rowCount?Response.json({ok:true}):Response.json({error:"Result unavailable or already published"},{status:409});
}
