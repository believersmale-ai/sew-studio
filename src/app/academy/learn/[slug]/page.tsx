import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { AcademyLearningUnavailable } from "@/components/academy/AcademyLearningUnavailable";
import { AcademyLearningShell } from "@/components/academy/AcademyLearningShell";
import { CleanScreen, CleanEmpty } from "@/components/atelier/clean/WorkspaceUI";
import { getTenant } from "@/lib/db/session";
import { LessonView } from "@/components/academy/LessonView";
import { SignInPanel } from "@/components/academy/SignInPanel";
import { getLearner } from "@/lib/academy/auth";
import { getCourse, getLesson, getProgress } from "@/lib/academy/data";
import { isCourseEnrolled } from "@/lib/academy/course-enrolment";
import { CourseEnrollment } from "@/components/academy/CourseEnrollment";
import { getPool } from "@/lib/db/pool";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Lesson", robots: { index: false } };

export default async function LearnPage({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<{ lesson?: string }> }) {
  const { slug } = await params;
  const { lesson: lessonParam } = await searchParams;
  const [course, studio] = await Promise.all([getCourse(slug), getTenant()]);
  if (!course) notFound();
  const learner = await getLearner(studio);
  if (studio && !learner) return <AcademyLearningUnavailable title={course.title}/>;
  if (course.lessons.length === 0) return (
    <AcademyLearningShell studio={!!studio} learner={!!learner}>
      <CleanScreen><h1 className="text-2xl font-semibold">{course.title}</h1><CleanEmpty title="No lessons yet" description="The Academy has not added lessons to this course. Choose another course or check back later."/></CleanScreen>
    </AcademyLearningShell>
  );
  const enrolled = !!learner && await isCourseEnrolled(learner.id, course.id);
  const progress = enrolled && learner ? await getProgress(learner.id, course.id) : {};
  const wanted = course.lessons.find((l) => l.id === lessonParam);
  const target = wanted ?? course.lessons.find((l) => !progress[l.id]?.completed) ?? course.lessons[0];
  const next = `/academy/learn/${encodeURIComponent(course.slug)}?lesson=${encodeURIComponent(target.id)}`;

  if (learner && !enrolled && !target.isPreview) return <AcademyLearningShell studio={!!studio} learner={true}>
    <CleanScreen><h1 className="text-2xl font-semibold">{course.title}</h1><CourseEnrollment slug={course.slug}/></CleanScreen>
  </AcademyLearningShell>;

  if (!learner && !target.isPreview) {
    return (
      <AcademyLearningShell studio={!!studio} learner={!!learner}>
        <section className="px-5 py-8 sm:px-8 sm:py-12">
          <div className="mx-auto max-w-md"><SignInPanel workspace next={next} intro={`Verify your Academy email to start ${course.title} and save your progress.`} /></div>
        </section>
      </AcademyLearningShell>
    );
  }
  const lesson = await getLesson(course.id, target.id);
  if (!lesson) notFound();
  const cert = enrolled && learner ? (await getPool().query("select code from public.academy_certificates where learner_id = $1 and course_id = $2", [learner.id, course.id])).rows[0]?.code ?? null : null;
  return (
    <AcademyLearningShell studio={!!studio} learner={!!learner}>
      {learner && !enrolled && <CleanScreen><CourseEnrollment slug={course.slug}/></CleanScreen>}
      <LessonView course={course} current={{ ...lesson, position: 0 } as never} progress={progress} signedIn={enrolled} existingCertificate={cert} />
    </AcademyLearningShell>
  );
}
