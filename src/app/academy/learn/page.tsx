import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { AcademyLearningShell } from "@/components/academy/AcademyLearningShell";
import { CleanScreen, CleanEmpty, CleanListRow } from "@/components/atelier/clean/WorkspaceUI";
import { getLearner } from "@/lib/academy/auth";
import { listEnrolledCourses } from "@/lib/academy/data";
import { getTenant } from "@/lib/db/session";
import { AcademyLearningUnavailable } from "@/components/academy/AcademyLearningUnavailable";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Academy courses", robots: { index: false } };

export default async function LearningCatalogue() {
  const studio = await getTenant();
  const learner = await getLearner(studio);
  if (!learner && !studio) redirect("/academy/sign-in?next=/academy/learn");
  if (!learner) return <AcademyLearningUnavailable/>;
  const courses = await listEnrolledCourses(learner.id);
  return (
    <AcademyLearningShell studio={!!studio} learner={!!learner}>
      <CleanScreen>
        <h1 className="text-2xl font-semibold">My enrolled Academy courses</h1>
        <Link href="/academy" className="text-sm font-semibold text-[#800020] underline">Browse the public Academy catalogue</Link>
        {!courses.length ? <CleanEmpty title="No courses enrolled yet" description="Visit the Academy catalogue and enrol in a course to start learning."/>
          : <div>{courses.map(course => <Link key={course.id} href={`/academy/learn/${encodeURIComponent(course.slug)}`} aria-label={`Open course: ${course.title}`} className="block min-w-0 rounded-sm hover:bg-[#FAF7F8] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#800020]">
            <CleanListRow title={course.title} subtitle={<>{course.subtitle && <span className="block">{course.subtitle}</span>}<span className="block text-xs">{[course.level, course.category, `${course.lessonCount} ${course.lessonCount === 1 ? "lesson" : "lessons"}`].filter(Boolean).join(" · ")}</span></>} trailing={<span className="font-semibold text-[#800020]">Open course</span>}/>
          </Link>)}</div>}
      </CleanScreen>
    </AcademyLearningShell>
  );
}
