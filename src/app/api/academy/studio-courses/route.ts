import { getTenant } from "@/lib/db/session";
import { getPool } from "@/lib/db/pool";
import { effectiveAccess } from "@/lib/role-access.server";

export const dynamic = "force-dynamic";

const HEADERS = { "Cache-Control": "private, no-store" };

/** Published online courses are a separate catalogue from studio apprenticeships.
 * Only catalogue metadata crosses into the studio. Course lessons, sign-in,
 * progress and certificates continue to use the existing Academy portal. */
export async function GET(request: Request) {
  const ctx = await getTenant();
  if (!ctx) return Response.json({ error: "Unauthorized" }, { status: 401, headers: HEADERS });

  const source = new URL(request.url).searchParams.get("source") ?? "curriculum";
  if (source !== "curriculum" && source !== "webinars") {
    return Response.json({ error: "Invalid learning section." }, { status: 400, headers: HEADERS });
  }

  try {
    const pool = getPool();
    const flag = await pool.query("select enabled from public.system_menu_settings where menu_key=$1", [source]);
    if (flag.rows[0]?.enabled === false || !(await effectiveAccess(ctx.role, source)).view) {
      return Response.json({ error: "This learning section is unavailable." }, { status: 403, headers: HEADERS });
    }

    // Same publication and ordering criteria as the Academy's public catalogue.
    // Do not join enrolments, media, quizzes, lesson bodies or studio data.
    const { rows } = await pool.query(`
      select c.id, c.slug, c.title, coalesce(c.subtitle,'') as subtitle,
             c.level, coalesce(c.category,'') as category,
             (select count(*)::int from public.academy_lessons l where l.course_id=c.id) as "lessonCount"
        from public.academy_courses c
       where c.published = true
       order by c.sort_order, c.created_at desc, c.id
    `);
    return Response.json(rows.map(({ id, slug, title, subtitle, level, category, lessonCount }) =>
      ({ id, slug, title, subtitle, level, category, lessonCount })), { headers: HEADERS });
  } catch (error) {
    console.error("[studio-courses] could not load published Academy courses", error);
    return Response.json({ error: "Could not load Academy courses." }, { status: 500, headers: HEADERS });
  }
}
