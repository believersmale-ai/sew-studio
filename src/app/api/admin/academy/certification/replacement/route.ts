import {getSystemAdminSession} from "@/lib/db/session";
import {adminHasArea} from "@/lib/admin-access";
import {getPool} from "@/lib/db/pool";
export async function POST(req:Request){
 const a=await getSystemAdminSession();if(!a||!adminHasArea(a,"academy"))return Response.json({error:"Forbidden"},{status:403});
 if(req.headers.get("sec-fetch-site")==="cross-site"||!req.headers.get("content-type")?.startsWith("application/json"))return Response.json({error:"Invalid request"},{status:400});
 const b=await req.json().catch(()=>null);
 if(!b||b.confirm!==true||typeof b.id!=="string"||!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(b.id)||typeof b.reason!=="string"||!b.reason.trim()||b.reason.length>1000)return Response.json({error:"Certificate, confirmation and reason required"},{status:400});
 const {rows}=await getPool().query(`insert into private.academy_certificates(program_id,trainee_id,issued_by,recipient_name,programme_title,replaces_certificate_id,replacement_reason)
 select c.program_id,c.trainee_id,$2,u.full_name,c.programme_title,c.id,$3
 from private.academy_certificates c join public.profiles u on u.id=c.trainee_id join public.training_programs p on p.id=c.program_id
 join private.academy_certification_policies policy on policy.program_id=p.id and policy.enabled
 join private.academy_completion_reviews review on review.program_id=p.id and review.trainee_id=u.id and review.programme_completed and review.practical_competencies_verified
 where c.id=$1 and c.revoked_at is not null and u.program_id=p.id and (p.shop_id is null or u.shop_id=p.shop_id) and u.role='trainee'
 and exists(select 1 from private.academy_assessments x where x.program_id=p.id)
 and not exists(select 1 from private.academy_assessments x left join private.academy_assessment_results r on r.assessment_id=x.id and r.trainee_id=u.id where x.program_id=p.id and (r.published_at is null or r.score is null or r.score<0 or r.score>x.max_score or r.score*100<x.max_score*policy.passing_percent))
 on conflict do nothing returning id,verification_code,issued_at,replaces_certificate_id`,[b.id,a.adminId,b.reason.trim()]);
 return rows.length?Response.json(rows[0],{status:201}):Response.json({error:"Replacement unavailable: eligibility, revocation or existing replacement conflict"},{status:409});
}
