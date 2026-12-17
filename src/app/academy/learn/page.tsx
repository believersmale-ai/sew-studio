import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { AcademyLearningShell } from "@/components/academy/AcademyLearningShell";
import { CleanScreen, CleanEmpty, CleanListRow } from "@/components/atelier/clean/WorkspaceUI";
import { getLearner } from "@/lib/academy/auth";
import { listPublishedCoursesStrict } from "@/lib/academy/data";
import { getTenant } from "@/lib/db/session";
import { studioCourseCatalogueAvailable } from "@/lib/academy/studio-catalogue-access";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Academy courses", robots: { index: false } };

export default async function LearningCatalogue() {
  const [learner, studio] = await Promise.all([getLearner(), getTenant()]);
  if (!learner && !studio) redirect("/academy/sign-in?next=/academy/learn");
  // Existing learner accounts may use the standalone Academy. Studio-only users
  // can browse the catalogue under the same role/platform controls as Curriculum.
  const allowed = learner || (studio && ((await studioCourseCatalogueAvailable(studio.role, "curriculum")) || (await studioCourseCatalogueAvailable(studio.role, "webinars"))));
  const courses = allowed ? await listPublishedCoursesStrict() : [];
  return (
    <AcademyLearningShell studio={!!studio} learner={!!learner}>
      <CleanScreen>
        <h1 className="text-2xl font-semibold">Academy courses</h1>
        {!allowed ? <CleanEmpty title="Course catalogue unavailable" description="Your studio does not currently have access to the learning sections. Contact your studio administrator for help."/>
          : !courses.length ? <CleanEmpty title="No courses published yet" description="Check back after the Academy publishes a course."/>
          : <div>{courses.map(course => <Link key={course.id} href={`/academy/learn/${encodeURIComponent(course.slug)}`} aria-label={`Open course: ${course.title}`} className="block min-w-0 rounded-sm hover:bg-[#FAF7F8] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#800020]">
            <CleanListRow title={course.title} subtitle={<>{course.subtitle && <span className="block">{course.subtitle}</span>}<span className="block text-xs">{[course.level, course.category, `${course.lessonCount} ${course.lessonCount === 1 ? "lesson" : "lessons"}`].filter(Boolean).join(" · ")}</span></>} trailing={<span className="font-semibold text-[#800020]">Open course</span>}/>
          </Link>)}</div>}
      </CleanScreen>
    </AcademyLearningShell>
  );
}
