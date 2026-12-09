import {getSystemAdminSession} from "@/lib/db/session";
import {adminHasArea} from "@/lib/admin-access";
import {getPool} from "@/lib/db/pool";
const uuid=(v:unknown):v is string=>typeof v==="string"&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);
export async function GET(req:Request){
 const a=await getSystemAdminSession();
 if(!a||!adminHasArea(a,"academy"))return new Response(null,{status:403});
 const q=new URL(req.url).searchParams,id=q.get("id"),trainee=q.get("traineeId");
 if(!uuid(id)||!uuid(trainee))return new Response(null,{status:404});
 const {rows}=await getPool().query("select e.mime,e.bytes from private.academy_assessment_evidence e join private.academy_assessments a on a.id=e.assessment_id where e.assessment_id=$1 and e.trainee_id=$2 and a.requires_moderation",[id,trainee]);
 if(!rows[0])return new Response(null,{status:404});
 return new Response(new Uint8Array(rows[0].bytes),{headers:{"Content-Type":rows[0].mime,"Content-Disposition":"attachment","Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff","Content-Security-Policy":"sandbox"}});
}
