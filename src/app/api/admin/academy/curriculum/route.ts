import { getSystemAdminSession } from "@/lib/db/session";
import { adminHasArea } from "@/lib/admin-access";
import { getPool } from "@/lib/db/pool";
import { curriculumUuid, publicationProblem, validateCurriculum } from "@/lib/academy/curriculum";
import type { PoolClient } from "pg";

const headers = { "Cache-Control": "private, no-store" };
const reply = (data: unknown, status = 200) => Response.json(data, { status, headers });
async function academyAdmin() {
  const a = await getSystemAdminSession();
  return a && adminHasArea(a, "academy") ? a : null;
}
const validRequest = (r: Request) => r.headers.get("sec-fetch-site") !== "cross-site" && r.headers.get("content-type")?.startsWith("application/json");
async function audit(client: PoolClient, adminId: string, action: string, id: string, shopId: string | null) {
  await client.query("insert into public.system_platform_audit_log(admin_id,action,entity,details) values($1,$2,'training_program',$3::jsonb)", [adminId, action, JSON.stringify({ id, shopId, scope: shopId ? "studio" : "academy" })]);
}
async function studioAvailable(client: PoolClient, shopId: string | null) {
  if (!shopId) return true;
  const check = await client.query("select id from public.shops where id=$1 and suspended_at is null for share", [shopId]);
  return !!check.rowCount;
}

export async function GET() {
  if (!await academyAdmin()) return reply({ error: "Forbidden" }, 403);
  try {
    const pool = getPool();
    const [shops, recommendations, drafts, programmes, templates] = await Promise.all([
      pool.query("select id,name from public.shops where suspended_at is null order by name"),
      pool.query("select r.id,r.recommendation,r.created_at,p.name as programme,s.name as studio from private.curriculum_recommendations r join public.training_programs p on p.id=r.program_id join public.shops s on s.id=r.shop_id order by r.created_at desc limit 100"),
      pool.query("select d.*,coalesce(s.name,'Sewsiness Academy') as studio from private.academy_curriculum_drafts d left join public.shops s on s.id=d.shop_id order by d.updated_at desc"),
      pool.query(`select p.id,p.shop_id,p.name,p.level,p.duration_weeks,p.description,p.created_at,p.withdrawn_at,
        coalesce(s.name,'Sewsiness Academy') as studio,
        coalesce((select jsonb_agg(jsonb_build_object('title',u.title,'outcomes',u.learning_outcomes,'criteria',u.assessment_criteria) order by u.order_index,u.id) from public.competency_units u where u.program_id=p.id),'[]'::jsonb) as units
        from public.training_programs p left join public.shops s on s.id=p.shop_id order by p.created_at desc`),
      pool.query("select t.*,null::uuid as shop_id,'Sewsiness Academy' as studio,'template' as kind from private.academy_curriculum_templates t order by created_at,id"),
    ]);
    return reply({ shops: shops.rows, recommendations: recommendations.rows, drafts: drafts.rows, programmes: programmes.rows, templates: templates.rows });
  } catch {
    return reply({ error: "Unable to load curriculum." }, 500);
  }
}

// Save as draft by default. The old studio-only submit no longer silently publishes.
export async function POST(req: Request) {
  const a = await academyAdmin();
  if (!a) return reply({ error: "Forbidden" }, 403);
  if (!validRequest(req)) return reply({ error: "Invalid request" }, 400);
  const input = validateCurriculum(await req.json().catch(() => null));
  if (!input) return reply({ error: "Check programme details and scope." }, 400);
  const client = await getPool().connect();
  try {
    await client.query("begin");
    if (!await studioAvailable(client, input.shopId)) {
      await client.query("rollback");
      return reply({ error: "Studio unavailable." }, 409);
    }
    const { rows } = await client.query("insert into private.academy_curriculum_drafts(shop_id,name,level,duration_weeks,description,units) values($1,$2,$3,$4,$5,$6::jsonb) returning id,revision", [input.shopId,input.name,input.level,input.weeks,input.description,JSON.stringify(input.units)]);
    await audit(client,a.adminId,"curriculum.draft.created",rows[0].id,input.shopId);
    await client.query("commit");
    return reply({ ...rows[0], status: "draft" }, 201);
  } catch {
    await client.query("rollback");
    return reply({ error: "Unable to save draft." }, 500);
  } finally { client.release(); }
}

export async function PATCH(req: Request) {
  const a = await academyAdmin();
  if (!a) return reply({ error: "Forbidden" }, 403);
  if (!validRequest(req)) return reply({ error: "Invalid request" }, 400);
  const b = await req.json().catch(() => null);
  if (curriculumUuid(b?.id) && ["withdraw","restore"].includes(b.action)) {
    if (b.confirm !== true || !["programme","template"].includes(b.target)) return reply({error:"Confirm the curriculum action first."},400);
    const client = await getPool().connect();
    try {
      await client.query("begin");
      const table = b.target === "template" ? "private.academy_curriculum_templates" : "public.training_programs";
      const result = await client.query(`update ${table} set withdrawn_at=${b.action==="withdraw"?"now()":"null"} where id=$1 and withdrawn_at is ${b.action==="withdraw"?"null":"not null"} returning id,${b.target==="template"?"null::uuid as shop_id":"shop_id"}`,[b.id]);
      if (!result.rowCount) { await client.query("rollback"); return reply({error:"Curriculum was already changed. Refresh and try again."},409); }
      await audit(client,a.adminId,`curriculum.${b.target}.${b.action}`,b.id,result.rows[0].shop_id);
      await client.query("commit");
      return reply({id:b.id,status:b.action==="withdraw"?"withdrawn":"published"});
    } catch {
      await client.query("rollback");
      return reply({error:"Unable to change curriculum availability."},500);
    } finally { client.release(); }
  }
  if (!curriculumUuid(b?.id) || !Number.isInteger(b?.revision) || b.revision < 1 ||
      !["save","publish"].includes(b.action)) return reply({ error: "Invalid draft action." }, 400);
  if (b.action === "publish" && b.confirm !== true) return reply({ error: "Confirm publication first." }, 400);
  const input = b.action === "save" ? validateCurriculum(b) : null;
  if (b.action === "save" && !input) return reply({ error: "Check programme details and scope." }, 400);

  const client = await getPool().connect();
  try {
    await client.query("begin");
    // Lock + revision protects other Academy admins' edits and repeated publication.
    const { rows } = await client.query("select * from private.academy_curriculum_drafts where id=$1 for update",[b.id]);
    const draft = rows[0];
    if (!draft || draft.revision !== b.revision) {
      await client.query("rollback");
      return reply({ error: "Draft changed or was already published. Refresh and try again." },409);
    }
    if (input) {
      if (!await studioAvailable(client,input.shopId)) {
        await client.query("rollback"); return reply({error:"Studio unavailable."},409);
      }
      const result = await client.query("update private.academy_curriculum_drafts set shop_id=$2,name=$3,level=$4,duration_weeks=$5,description=$6,units=$7::jsonb,revision=revision+1,updated_at=now() where id=$1 returning id,revision",[draft.id,input.shopId,input.name,input.level,input.weeks,input.description,JSON.stringify(input.units)]);
      await audit(client,a.adminId,"curriculum.draft.updated",draft.id,input.shopId);
      await client.query("commit");
      return reply({...result.rows[0],status:"draft"});
    }
    const saved = validateCurriculum({scope:draft.shop_id?"studio":"academy",shopId:draft.shop_id,name:draft.name,level:draft.level,weeks:draft.duration_weeks,description:draft.description,units:draft.units});
    const problem = saved ? publicationProblem(saved) : "Check the saved draft details.";
    if (!saved || problem) {
      await client.query("rollback"); return reply({error:problem},400);
    }
    if (!await studioAvailable(client,saved.shopId)) {
      await client.query("rollback"); return reply({error:"Studio unavailable."},409);
    }
    if (saved.shopId === null) {
      await client.query("insert into private.academy_curriculum_templates(id,name,level,duration_weeks,description,units) values($1,$2,$3,$4,$5,$6::jsonb)",[draft.id,saved.name,saved.level,saved.weeks,saved.description,JSON.stringify(saved.units)]);
    } else {
    await client.query("insert into public.training_programs(id,shop_id,name,level,duration_weeks,description,created_by_id) values($1,$2,$3,$4,$5,$6,null)",[draft.id,saved.shopId,saved.name,saved.level,saved.weeks,saved.description]);
    for (const [i,u] of saved.units.entries()) {
      await client.query("insert into public.competency_units(shop_id,program_id,title,learning_outcomes,assessment_criteria,order_index) values($1,$2,$3,$4,$5,$6)",[saved.shopId,draft.id,u.title,u.outcomes,u.criteria,i]);
    }
    }
    await audit(client,a.adminId,saved.shopId?"curriculum.published":"curriculum.template.published",draft.id,saved.shopId);
    await client.query("delete from private.academy_curriculum_drafts where id=$1",[draft.id]);
    await client.query("commit");
    return reply({id:draft.id,status:"published"});
  } catch {
    await client.query("rollback"); return reply({error:"Unable to update programme."},500);
  } finally { client.release(); }
}

