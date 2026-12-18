import { getTenant } from "@/lib/db/session";
import { getPool } from "@/lib/db/pool";
import { studioAcademyAccess } from "@/lib/academy/studio-access";
import { curriculumUuid, publicationProblem, validateCurriculum } from "@/lib/academy/curriculum";

export const dynamic = "force-dynamic";
const reply = (data: unknown, status=200) => Response.json(data,{status,headers:{"Cache-Control":"private, no-store"}});
const validRequest = (r:Request) => r.headers.get("sec-fetch-site")!=="cross-site" && r.headers.get("content-type")?.startsWith("application/json");
const manager = (role:string) => role==="madam" || role==="trainer";

// Full template (including criteria) is visible only to eligible managers.
// Other signed-in roles use the deliberately limited outlines endpoint.
export async function GET() {
  const ctx=await getTenant();
  if(!ctx)return reply({error:"Unauthorized"},401);
  if(!manager(ctx.role)||!await studioAcademyAccess(ctx))return reply({error:"Studio Academy manager access is required."},403);
  try {
    const {rows}=await getPool().query("select id,name,level,duration_weeks as \"durationWeeks\",description,units from private.academy_curriculum_templates where withdrawn_at is null order by created_at,id");
    return reply(rows);
  } catch { return reply({error:"Could not load suggested templates."},500); }
}

async function save(req:Request, edit:boolean) {
  const ctx=await getTenant();
  if(!ctx)return reply({error:"Unauthorized"},401);
  if(!manager(ctx.role)||!await studioAcademyAccess(ctx,true))return reply({error:"Studio Academy editing access is required."},403);
  if(!validRequest(req))return reply({error:"Invalid request."},400);
  const b=await req.json().catch(()=>null);
  if(!b || !curriculumUuid(edit?b.id:b.templateId))return reply({error:"Choose an available curriculum template or studio copy."},400);
  // The authenticated workspace supplies scope; the submitted tenant is never trusted.
  const input=validateCurriculum({...b,scope:"studio",shopId:ctx.shopId});
  if(!input)return reply({error:"Check programme details and units."},400);
  const problem=publicationProblem(input);
  if(problem)return reply({error:problem},400);
  const client=await getPool().connect();
  try {
    await client.query("begin");
    let id:string;
    if(edit){
      const {rows}=await client.query("select id,template_revision from public.training_programs where id=$1 and shop_id=$2 and origin_template_id is not null and withdrawn_at is null for update",[b.id,ctx.shopId]);
      if(!rows.length){await client.query("rollback");return reply({error:"Studio curriculum copy not found."},404);}
      if(!Number.isInteger(b.revision)||b.revision!==rows[0].template_revision){await client.query("rollback");return reply({error:"The copy changed. Refresh and try again."},409);}
      id=rows[0].id;
      // Do not change curriculum or assessment definitions already in use.
      // Create a new copy/version instead. The programme lock also serializes
      // new enrolments (see check_active_curriculum_assignment).
      const activity=await client.query(`select exists(select 1 from public.profiles where program_id=$1)
        or exists(select 1 from public.tasks t join public.competency_units u on u.id=t.competency_unit_id where u.program_id=$1)
        or exists(select 1 from private.academy_assessments where program_id=$1)
        or exists(select 1 from private.academy_materials where program_id=$1)
        or exists(select 1 from private.academy_certificates where program_id=$1) as used`,[id]);
      if(activity.rows[0]?.used){await client.query("rollback");return reply({error:"This copy is already in use. Make a new customized copy to preserve existing training records."},409);}
      const current=await client.query("select id from public.competency_units where program_id=$1 and shop_id=$2 order by order_index,id for update",[id,ctx.shopId]);
      // Keep stable existing unit IDs; new units may be appended.
      if(input.units.length<current.rows.length || !Array.isArray(b.unitIds) || b.unitIds.length!==current.rows.length || !current.rows.every((r,i)=>r.id===b.unitIds[i])){
        await client.query("rollback");return reply({error:"Existing units cannot be removed or reordered after saving. Create a new copy for structural changes."},409);
      }
      await client.query("update public.training_programs set name=$3,level=$4,duration_weeks=$5,description=$6,template_revision=template_revision+1,updated_at=now() where id=$1 and shop_id=$2",[id,ctx.shopId,input.name,input.level,input.weeks,input.description]);
      for(const [i,u] of input.units.entries()){
        if(i<current.rows.length)await client.query("update public.competency_units set title=$3,learning_outcomes=$4,assessment_criteria=$5,updated_at=now() where id=$1 and shop_id=$2",[current.rows[i].id,ctx.shopId,u.title,u.outcomes,u.criteria]);
        else await client.query("insert into public.competency_units(shop_id,program_id,title,learning_outcomes,assessment_criteria,order_index) values($1,$2,$3,$4,$5,$6)",[ctx.shopId,id,u.title,u.outcomes,u.criteria,i]);
      }
    } else {
      const source=await client.query("select id from private.academy_curriculum_templates where id=$1 and withdrawn_at is null for share",[b.templateId]);
      if(!source.rowCount){await client.query("rollback");return reply({error:"This template is no longer available."},409);}
      const {rows}=await client.query("insert into public.training_programs(shop_id,name,level,duration_weeks,description,created_by_id,origin_template_id) values($1,$2,$3,$4,$5,$6,$7) returning id",[ctx.shopId,input.name,input.level,input.weeks,input.description,ctx.userId,b.templateId]);
      id=rows[0].id;
      for(const [i,u] of input.units.entries())await client.query("insert into public.competency_units(shop_id,program_id,title,learning_outcomes,assessment_criteria,order_index) values($1,$2,$3,$4,$5,$6)",[ctx.shopId,id,u.title,u.outcomes,u.criteria,i]);
    }
    await client.query("commit");
    return reply({id},edit?200:201);
  } catch(error) {
    await client.query("rollback");
    console.error("[curriculum-templates]",error);
    return reply({error:"Could not save the studio curriculum copy."},500);
  } finally { client.release(); }
}
export async function POST(req:Request){return save(req,false);}
export async function PATCH(req:Request){return save(req,true);}
