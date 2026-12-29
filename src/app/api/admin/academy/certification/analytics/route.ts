import {getSystemAdminSession} from "@/lib/db/session";
import {adminHasArea} from "@/lib/admin-access";
import {getPool} from "@/lib/db/pool";
export async function GET(req:Request){
 const a=await getSystemAdminSession();if(!a||!adminHasArea(a,"academy"))return Response.json({error:"Forbidden"},{status:403});
 const {rows}=await getPool().query(`select p.id,p.name,
 (select count(*)::int from public.profiles u where u.program_id=p.id and (p.shop_id is null or u.shop_id=p.shop_id) and u.role='trainee') enrolled,
 (select count(*)::int from private.academy_completion_reviews r join public.profiles u on u.id=r.trainee_id where r.program_id=p.id and u.program_id=p.id and (p.shop_id is null or u.shop_id=p.shop_id) and u.role='trainee' and r.programme_completed) completed,
 (select count(*)::int from private.academy_certificates c where c.program_id=p.id) issued,
 (select count(*)::int from private.academy_certificates c where c.program_id=p.id and c.revoked_at is null) active,
 (select count(*)::int from private.academy_certificates c where c.program_id=p.id and c.revoked_at is not null) revoked,
 (select count(*)::int from private.academy_certificates c where c.program_id=p.id and c.replaces_certificate_id is not null) replacements,
 (select count(*)::int from public.profiles u join private.academy_certification_policies policy on policy.program_id=p.id and policy.enabled join private.academy_completion_reviews review on review.program_id=p.id and review.trainee_id=u.id and review.programme_completed and review.practical_competencies_verified where u.program_id=p.id and (p.shop_id is null or u.shop_id=p.shop_id) and u.role='trainee' and not exists(select 1 from private.academy_certificates c where c.program_id=p.id and c.trainee_id=u.id) and exists(select 1 from private.academy_assessments x where x.program_id=p.id) and not exists(select 1 from private.academy_assessments x left join private.academy_assessment_results r on r.assessment_id=x.id and r.trainee_id=u.id where x.program_id=p.id and (r.published_at is null or r.score is null or r.score<0 or r.score>x.max_score or r.score*100<x.max_score*policy.passing_percent))) eligible_pending
 from public.training_programs p order by p.name,p.id`);
 const headers={"Cache-Control":"private, no-store"};
 if(new URL(req.url).searchParams.get("format")==="csv"){
 const fields=["name","enrolled","completed","issued","active","revoked","replacements","eligible_pending"];
 const cell=(v:unknown)=>{let s=String(v??"");if(/^[\s]*[=+@-]/.test(s)||/^[\t\r\n]/.test(s))s="'"+s;return '"'+s.replace(/"/g,'""')+'"';};
 return new Response([fields.join(","),...rows.map(r=>fields.map(k=>cell(r[k])).join(","))].join("\r\n"),{headers:{...headers,"Content-Type":"text/csv; charset=utf-8","Content-Disposition":"attachment; filename=certification-report.csv"}});
 }
 return Response.json(rows,{headers});
}
