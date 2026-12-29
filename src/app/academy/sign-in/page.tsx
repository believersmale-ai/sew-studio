import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { AcademyLearningUnavailable } from "@/components/academy/AcademyLearningUnavailable";
import { AcademyLearningShell } from "@/components/academy/AcademyLearningShell";
import { getTenant } from "@/lib/db/session";
import { SignInPanel } from "@/components/academy/SignInPanel";
import { getLearner, safeNext } from "@/lib/academy/auth";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Sign in to the Academy", robots: { index: false } };

export default async function SignInPage({ searchParams }: { searchParams: Promise<{ next?: string; expired?: string }> }) {
  const sp = await searchParams;
  const next = safeNext(sp.next);
  const studio = await getTenant();
  const learner = await getLearner(studio);
  if (learner) redirect(next);
  if (studio) return <AcademyLearningUnavailable current="sign-in"/>;
  return (
    <AcademyLearningShell studio={!!studio} current="sign-in">
      <section className="px-5 py-8 sm:px-8 sm:py-12">
        <div className="mx-auto max-w-md">
          {sp.expired && <p role="alert" className="mb-4 rounded-xl bg-[#fff4e5] px-4 py-3 text-sm text-[#7a4a00]">That sign-in link has expired or was already used. Ask for a new code below.</p>}
          <SignInPanel workspace next={next} />
        </div>
      </section>
    </AcademyLearningShell>
  );
}
