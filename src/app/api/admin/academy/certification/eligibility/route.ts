import {getSystemAdminSession} from "@/lib/db/session";
import {adminHasArea} from "@/lib/admin-access";
import {getPool} from "@/lib/db/pool";
const uuid=(v:unknown):v is string=>typeof v==="string"&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);
export async function GET(req:Request){
 const admin=await getSystemAdminSession();
 if(!admin||!adminHasArea(admin,"academy"))return Response.json({error:"Forbidden"},{status:403});
 const q=new URL(req.url).searchParams,program=q.get("programId"),trainee=q.get("traineeId");
 if(!uuid(program)||!uuid(trainee))return Response.json({error:"Invalid identifiers"},{status:400});
 const {rows}=await getPool().query(`select p.enabled,p.passing_percent,
 count(a.id)::int as required_assessments,
 count(a.id) filter(where r.published_at is not null and r.score between 0 and a.max_score)::int as published_assessments,
 count(a.id) filter(where r.published_at is not null and r.score between 0 and a.max_score and r.score*100>=a.max_score*p.passing_percent)::int as passed_assessments
 from private.academy_certification_policies p
 left join private.academy_assessments a on a.program_id=p.program_id
 left join private.academy_assessment_results r on r.assessment_id=a.id and r.trainee_id=$2
 where p.program_id=$1 group by p.enabled,p.passing_percent`,[program,trainee]);
 const row=rows[0];
 const assessmentRequirementsMet=Boolean(row?.enabled&&row.required_assessments>0&&row.required_assessments===row.passed_assessments);
 return Response.json({policy:row??null,assessmentRequirementsMet,eligibleForIssuance:false,remainingChecks:["Programme enrolment and completion","Practical competency requirements","Administrator issuance approval"]},{headers:{"Cache-Control":"private, no-store"}});
}
