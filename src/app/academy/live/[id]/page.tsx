import type { Metadata } from "next";
import { SiteShell } from "@/components/site/SiteShell";
import { AcademyLearningShell } from "@/components/academy/AcademyLearningShell";
import { AcademyLearningUnavailable } from "@/components/academy/AcademyLearningUnavailable";
import { getTenant } from "@/lib/db/session";
import { getLearner } from "@/lib/academy/auth";
import { LiveRoom } from "@/components/academy/LiveRoom";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Live class", robots: { index: false } };

export default async function LivePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const studio = await getTenant();
  const learner = await getLearner(studio);
  if (studio && !learner) return <AcademyLearningUnavailable title="Live class"/>;
  if (learner) return <AcademyLearningShell studio={!!studio} learner><LiveRoom id={id}/></AcademyLearningShell>;
  return <SiteShell><LiveRoom id={id} /></SiteShell>;
}
