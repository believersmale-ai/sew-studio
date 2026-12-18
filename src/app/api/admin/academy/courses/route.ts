import { audit, requireAdmin, slugify } from "@/lib/academy/admin";
import { json, text } from "@/lib/academy/http";
import { curriculumUuid } from "@/lib/academy/curriculum";
import { getPool } from "@/lib/db/pool";

export const dynamic = "force-dynamic";
const LEVELS = ["Beginner", "Intermediate", "Advanced"];

export async function GET() {
  const a = await requireAdmin(); if ("error" in a) return a.error;
  const { rows } = await getPool().query(
    `select c.id, c.slug, c.title, c.subtitle, c.level, c.category, c.published, c.sort_order as "sortOrder",
            (select count(*)::int from public.academy_lessons l where l.course_id = c.id) as "lessonCount",
            (select count(*)::int from public.academy_enrollments e where e.course_id = c.id) as learners,
            (select count(*)::int from public.academy_certificates x where x.course_id = c.id) as certificates
       from public.academy_courses c order by c.sort_order, c.created_at desc, c.id`);
  return json(rows);
}

export async function POST(req: Request) {
  const a = await requireAdmin(); if ("error" in a) return a.error;
  const b = await req.json().catch(() => ({}));
  const title = text(b.title, 150);
  if (!title) return json({ error: "Give the course a title." }, 400);
  const pool = getPool();
  let slug = slugify(title);
  if ((await pool.query("select 1 from public.academy_courses where lower(slug) = $1", [slug])).rowCount) slug = `${slug}-${Math.random().toString(36).slice(2, 6)}`;
  const { rows } = await pool.query(
    `insert into public.academy_courses (slug, title, subtitle, level, category, sort_order) values ($1, $2, $3, $4, $5, (select coalesce(max(sort_order),-1)+1 from public.academy_courses)) returning id`,
    [slug, title, text(b.subtitle, 200) || null, LEVELS.includes(b.level) ? b.level : "Beginner", text(b.category, 60) || null]);
  await audit(a.session.adminId, "academy.course.created", { id: rows[0].id, title });
  return json({ id: rows[0].id }, 201);
}

/** Save a complete ordering atomically; stale lists cannot overwrite newer changes. */
export async function PATCH(req: Request) {
  const a = await requireAdmin(); if ("error" in a) return a.error;
  if (req.headers.get("sec-fetch-site") === "cross-site" || !req.headers.get("content-type")?.startsWith("application/json")) return json({error:"Invalid request."},400);
  const b = await req.json().catch(() => null);
  const ids = b?.orderedIds, expected = b?.expectedIds;
  if (!Array.isArray(ids) || !Array.isArray(expected) || ids.length !== expected.length || ids.length > 5000 ||
      !ids.every(curriculumUuid) || !expected.every(curriculumUuid) || new Set(ids).size !== ids.length ||
      new Set(expected).size !== expected.length || !ids.every(id => expected.includes(id))) return json({error:"Invalid course order."},400);
  const client = await getPool().connect();
  try {
    await client.query("begin");
    await client.query("lock table public.academy_courses in share row exclusive mode");
    const {rows} = await client.query("select id from public.academy_courses order by sort_order,created_at desc,id");
    if (JSON.stringify(rows.map(r=>r.id)) !== JSON.stringify(expected)) {
      await client.query("rollback");
      return json({error:"The course list changed. Refresh and try again."},409);
    }
    await client.query("update public.academy_courses c set sort_order=o.position-1 from unnest($1::uuid[]) with ordinality o(id,position) where c.id=o.id",[ids]);
    await client.query("insert into public.system_platform_audit_log(admin_id,action,entity,details) values($1,'academy.courses.reordered','academy',$2::jsonb)",[a.session.adminId,JSON.stringify({orderedIds:ids})]);
    await client.query("commit");
    return json({ok:true});
  } catch {
    await client.query("rollback");
    return json({error:"Could not save course order."},500);
  } finally { client.release(); }
}
