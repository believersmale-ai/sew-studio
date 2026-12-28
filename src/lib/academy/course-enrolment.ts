import { getPool } from "@/lib/db/pool";

/** Academy course entitlement is attached to the authenticated learner, never a studio. */
export async function isCourseEnrolled(learnerId: string, courseId: string): Promise<boolean> {
  const { rowCount } = await getPool().query(
    "select 1 from public.academy_enrollments e join public.academy_courses c on c.id=e.course_id where e.learner_id=$1 and e.course_id=$2 and c.published",
    [learnerId, courseId]
  );
  return !!rowCount;
}
