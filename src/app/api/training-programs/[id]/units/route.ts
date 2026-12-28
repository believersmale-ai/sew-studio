import { studioAcademyAccess } from "@/lib/academy/studio-access";
import { getTenant } from "@/lib/db/session";
import { getPool } from "@/lib/db/pool";
import { curriculumUuid } from "@/lib/academy/curriculum";

export async function POST(req:Request,{params}:{params:Promise<{id:string}>}) {
  const reply=(body:unknown,status=200)=>Response.json(body,{status,headers:{"Cache-Control":"private, no-store"}});
  const ctx=await getTenant();
  if(!ctx)return reply({error:"Unauthorized"},401);
  if(!["madam","trainer"].includes(ctx.role)||!await studioAcademyAccess(ctx,true))return reply({error:"Studio apprenticeship editing access is required."},403);
  if(req.headers.get("sec-fetch-site")==="cross-site"||!req.headers.get("content-type")?.startsWith("application/json"))return reply({error:"Invalid request."},400);
  const {id}=await params; const b=await req.json().catch(()=>null);
  const bounded=(v:unknown,n:number)=>typeof v==="string"&&v.trim().length<=n;
  if(!curriculumUuid(id)||!b||!bounded(b.title,150)||!b.title.trim()||!bounded(b.learningOutcomes,3000)||!bounded(b.assessmentCriteria,3000)||
    (b.code!=null&&!bounded(b.code,80))||(b.nominalHours!=null&&(!Number.isInteger(b.nominalHours)||b.nominalHours<0||b.nominalHours>10000)))return reply({error:"Check competency details."},400);
  const client=await getPool().connect();
  try {
    await client.query("begin");
    const p=await client.query("select id from public.training_programs where id=$1 and shop_id=$2 and withdrawn_at is null for update",[id,ctx.shopId]);
    if(!p.rowCount){await client.query("rollback");return reply({error:"Studio programme not found."},404);}
    const used=await client.query(`select exists(select 1 from public.profiles where program_id=$1)
      or exists(select 1 from public.tasks t join public.competency_units u on u.id=t.competency_unit_id where u.program_id=$1)
      or exists(select 1 from private.academy_assessments where program_id=$1)
      or exists(select 1 from private.academy_materials where program_id=$1)
      or exists(select 1 from private.academy_certificates where program_id=$1) as used`,[id]);
    if(used.rows[0]?.used){await client.query("rollback");return reply({error:"This programme is already in use. Create a new programme to preserve existing curriculum and grades."},409);}
    const {rows}=await client.query(`insert into public.competency_units(shop_id,program_id,title,code,nominal_hours,learning_outcomes,assessment_criteria,order_index)
      select $1,$2,$3,$4,$5,$6,$7,coalesce(max(order_index)+1,0) from public.competency_units where program_id=$2
      having count(*)<100 returning id`,[ctx.shopId,id,b.title.trim(),b.code?.trim()||null,b.nominalHours??null,b.learningOutcomes.trim(),b.assessmentCriteria.trim()]);
    if(!rows.length){await client.query("rollback");return reply({error:"Programme already has the maximum number of units."},409);}
    await client.query("commit");return reply(rows[0],201);
  }catch{await client.query("rollback");return reply({error:"Unable to add competency unit."},500);}
  finally{client.release();}
}
