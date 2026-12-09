import {getSystemAdminSession} from "@/lib/db/session";
import {adminHasArea} from "@/lib/admin-access";
import {getPool} from "@/lib/db/pool";
const uuid=(v:unknown):v is string=>typeof v==="string"&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);
export async function GET(req:Request){
 const admin=await getSystemAdminSession();if(!admin||!adminHasArea(admin,"trainings"))return Response.json({error:"Forbidden"},{status:403});
 const id=new URL(req.url).searchParams.get("id");if(!uuid(id))return Response.json({error:"Invalid applicant"},{status:400});
 const pool=getPool();
 const sessions=await pool.query("select id,title,starts_at,status from public.system_public_trainings where status='Scheduled' order by starts_at nulls last limit 100");
 const allocations=await pool.query("select a.training_id,a.attendance,t.title,t.starts_at from private.training_interest_allocations a join public.system_public_trainings t on t.id=a.training_id where a.interest_id=$1 order by t.starts_at desc",[id]);
 return Response.json({sessions:sessions.rows,allocations:allocations.rows},{headers:{"Cache-Control":"private, no-store"}});
}
export async function POST(req:Request){
 const admin=await getSystemAdminSession();if(!admin||!adminHasArea(admin,"trainings"))return Response.json({error:"Forbidden"},{status:403});
 if(req.headers.get("sec-fetch-site")==="cross-site"||!req.headers.get("content-type")?.startsWith("application/json"))return Response.json({error:"Invalid request"},{status:400});
 const b=await req.json().catch(()=>null);if(!b||!uuid(b.id)||!uuid(b.trainingId)||!["allocate","attendance"].includes(b.action))return Response.json({error:"Invalid details"},{status:400});
 const pool=getPool();
 if(b.action==="allocate"){
 const result=await pool.query("insert into private.training_interest_allocations(interest_id,training_id) select i.id,t.id from private.training_interest i cross join public.system_public_trainings t where i.id=$1 and i.status='admitted' and t.id=$2 and t.status='Scheduled' on conflict do nothing returning interest_id",[b.id,b.trainingId]);
 if(!result.rowCount)return Response.json({error:"Already allocated or applicant/session not eligible."},{status:409});
 }else{
 if(!["pending","present","absent"].includes(b.attendance))return Response.json({error:"Invalid attendance"},{status:400});
 const result=await pool.query("update private.training_interest_allocations set attendance=$3 where interest_id=$1 and training_id=$2 returning interest_id",[b.id,b.trainingId,b.attendance]);if(!result.rowCount)return Response.json({error:"Allocation not found"},{status:404});
 }
 return Response.json({ok:true});
}