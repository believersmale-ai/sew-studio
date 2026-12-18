import { getTenant } from "@/lib/db/session";
import { getPool } from "@/lib/db/pool";
import { effectiveAccess } from "@/lib/role-access.server";

export const dynamic = "force-dynamic";

// Deliberately separate from operational curriculum: never return enrollments,
// grading criteria, materials, instructor-only fields, studio-only content or drafts.
export async function GET() {
  const ctx = await getTenant();
  if (!ctx) return Response.json({ error: "Unauthorized" }, { status: 401 });
  try {
    const pool = getPool();
    const flag = await pool.query("select enabled from public.system_menu_settings where menu_key='curriculum'");
    if (flag.rows[0]?.enabled === false) return Response.json({ error: "Curriculum is disabled by the platform administrator." }, { status: 403 });
    if (!(await effectiveAccess(ctx.role, "curriculum")).view) return Response.json({ error: "Your role cannot view the curriculum." }, { status: 403 });
    const { rows } = await pool.query(`
      select p.id,p.name,p.level,p.duration_weeks as "durationWeeks",p.description,'programme' as kind,
        coalesce((select jsonb_agg(jsonb_build_object('title',u.title,'outcomes',u.learning_outcomes)
          order by u.order_index,u.id) from public.competency_units u
          where u.program_id=p.id and u.shop_id is null),'[]'::jsonb) as units
      from public.training_programs p where p.shop_id is null and p.withdrawn_at is null
      union all
      select t.id,t.name,t.level,t.duration_weeks,t.description,'template' as kind,
        coalesce((select jsonb_agg(jsonb_build_object('title',u.value->>'title','outcomes',u.value->>'outcomes') order by u.position)
          from jsonb_array_elements(t.units) with ordinality u(value,position)),'[]'::jsonb)
      from private.academy_curriculum_templates t where t.withdrawn_at is null
      order by kind,name,id
    `);
    return Response.json(rows, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    console.error("[curriculum-outlines]", error);
    return Response.json({ error: "Could not load programme outlines." }, { status: 500 });
  }
}

