import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { AcademyLearningUnavailable } from "@/components/academy/AcademyLearningUnavailable";
import { AcademyLearningShell } from "@/components/academy/AcademyLearningShell";
import { getTenant } from "@/lib/db/session";
import { getLearner } from "@/lib/academy/auth";
import { getLearnerDashboard } from "@/lib/academy/data";
import { LearnerDashboard } from "@/components/academy/LearnerDashboard";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "My learning", robots: { index: false } };

export default async function MyLearning() {
  const studio = await getTenant();
  const learner = await getLearner(studio);
  if (studio && !learner) return <AcademyLearningUnavailable title="My learning" current="learning"/>;
  if (!learner) redirect("/academy/sign-in?next=/academy/me");
  const d = await getLearnerDashboard(learner.id);
  return (
    <AcademyLearningShell studio={!!studio} learner current="learning">
      <LearnerDashboard learner={learner} data={d}/>
    </AcademyLearningShell>
  );
}
