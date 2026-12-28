import { MaterialLibrary } from "@/components/academy/MaterialLibrary";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { AcademyLearningUnavailable } from "@/components/academy/AcademyLearningUnavailable";
import { AcademyLearningShell } from "@/components/academy/AcademyLearningShell";
import { CleanScreen, CleanSection, CleanEmpty, CleanListRow } from "@/components/atelier/clean/WorkspaceUI";
import { getTenant } from "@/lib/db/session";
import { SignOutButton } from "@/components/academy/SignOutButton";
import { getLearner } from "@/lib/academy/auth";
import { getLearnerDashboard } from "@/lib/academy/data";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "My learning", robots: { index: false } };

const outlineLink = "inline-flex min-h-11 items-center justify-center rounded-lg border border-[#800020] px-3 py-2 text-sm font-semibold text-[#800020] hover:bg-[#FAF5F6]";

export default async function MyLearning() {
  const studio = await getTenant();
  const learner = await getLearner(studio);
  if (studio && !learner) return <AcademyLearningUnavailable title="My learning" current="learning"/>;
  if (!learner) redirect("/academy/sign-in?next=/academy/me");
  const d = await getLearnerDashboard(learner.id);
  return (
    <AcademyLearningShell studio={!!studio} learner current="learning">
      <CleanScreen>
        <div>
          <h1 className="text-2xl font-semibold">My learning</h1>
          <div className="flex flex-wrap items-center justify-between gap-x-4">
            <p className="min-w-0 break-all text-sm text-stone-600">{learner.email}</p>
            {learner.authKind === "email" && <SignOutButton />}
          </div>
          {d.streak > 1 && <p className="text-sm font-semibold text-[#800020]">{d.streak}-day learning streak</p>}
        </div>
        <CleanSection title="My courses">
          {d.courses.length === 0 ? (
            <CleanEmpty title="No courses started" description="Choose a published course and enrol to start learning." action={<Link className={outlineLink} href="/academy">Browse courses</Link>}/>
          ) : (
            <div>{d.courses.map(c => {
              const pct = c.lessonCount ? Math.round((c.done / c.lessonCount) * 100) : 0;
              const href = c.lastLessonId ? `/academy/learn/${c.slug}?lesson=${c.lastLessonId}` : `/academy/learn/${c.slug}`;
              return <CleanListRow key={c.id} title={c.title} subtitle={<>
                <span className="my-2 block h-2 max-w-sm rounded-full bg-[#f0e2e6]" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label={`${c.title} progress`}><span className="block h-2 rounded-full bg-[#800020]" style={{width:`${pct}%`}}/></span>
                <span>{c.done} of {c.lessonCount} {c.lessonCount === 1 ? "lesson" : "lessons"}{c.completedAt ? " · Completed" : ""}</span>
              </>} trailing={<Link href={href} className={outlineLink}>{c.completedAt ? "Review" : "Continue"}</Link>}/>;
            })}</div>
          )}
        </CleanSection>
        <MaterialLibrary scope="session"/>
        <CleanSection title="My certificates">
          {d.certificates.length === 0 ? <CleanEmpty title="No certificates yet" description="Finish every lesson in a course to earn your first certificate."/> : (
            <div>{d.certificates.map(c => <CleanListRow key={c.code} title={c.courseTitle} subtitle={<span>Number {c.code} · {new Date(c.issuedAt).toLocaleDateString("en-GB", { dateStyle: "long", timeZone: "UTC" })}</span>}
              trailing={<a href={`/api/academy/certificates/${c.code}/pdf`} target="_blank" rel="noopener" className={outlineLink}>Download</a>}/>)}</div>
          )}
        </CleanSection>
      </CleanScreen>
    </AcademyLearningShell>
  );
}
