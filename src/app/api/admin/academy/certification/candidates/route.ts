import {getSystemAdminSession} from "@/lib/db/session";
import {adminHasArea} from "@/lib/admin-access";
import {getPool} from "@/lib/db/pool";
export async function GET(){
 const admin=await getSystemAdminSession();
 if(!admin||!adminHasArea(admin,"academy"))return Response.json({error:"Forbidden"},{status:403});
 const {rows}=await getPool().query(`select p.id as program_id,p.name as programme,u.id as trainee_id,u.full_name,
 coalesce(v.programme_completed,false) as completed,coalesce(v.practical_competencies_verified,false) as practical_verified,v.review_note,
 coalesce(c.enabled,false) as enabled,c.passing_percent,
 exists(select 1 from private.academy_assessments a where a.program_id=p.id) and not exists(select 1 from private.academy_assessments a where a.program_id=p.id and not exists(select 1 from private.academy_assessment_results r where r.assessment_id=a.id and r.trainee_id=u.id and r.published_at is not null and r.score between 0 and a.max_score and r.score*100>=a.max_score*c.passing_percent)) as assessments_passed,
 cert.id as certificate_id
 from public.training_programs p join public.profiles u on u.program_id=p.id and (p.shop_id is null or u.shop_id=p.shop_id) and u.role='trainee'
 left join private.academy_certification_policies c on c.program_id=p.id
 left join private.academy_completion_reviews v on v.program_id=p.id and v.trainee_id=u.id
 left join private.academy_certificates cert on cert.program_id=p.id and cert.trainee_id=u.id and cert.revoked_at is null
 order by p.name,u.full_name,u.id`);
 return Response.json(rows,{headers:{"Cache-Control":"private, no-store"}});
}
