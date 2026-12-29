import type {Metadata} from "next";
import {notFound} from "next/navigation";
import {getSystemAdminSession} from "@/lib/db/session";
import {syntheticFeedbackEnabled} from "@/lib/pilot-feedback-gate";
import {sampleSyntheticEvents,summarizeSyntheticEvents} from "@/lib/pilot-feedback";
import {ShieldCheck,ChevronRight,ClipboardList,FlaskConical} from "lucide-react";

export const dynamic="force-dynamic";
export const metadata:Metadata={title:"Synthetic pilot feedback lab",robots:{index:false,follow:false}};
export default async function Page(){
 if(!syntheticFeedbackEnabled(process.env))notFound();
 const s=await getSystemAdminSession();if(!s?.isSuper)notFound();
 const summary=summarizeSyntheticEvents(sampleSyntheticEvents());
 return <main className="mx-auto max-w-5xl space-y-5 p-4 sm:p-8">
  <a href="/admin" className="inline-flex min-h-11 items-center text-sm font-semibold text-[#800020] underline">Back to platform overview</a>
  <header className="rounded-2xl bg-[#800020] p-5 text-white sm:p-8">
   <div className="flex items-center gap-2 text-sm font-semibold text-[#E6C58D]"><FlaskConical className="size-5" aria-hidden="true"/>Synthetic feedback lab</div>
   <h1 className="mt-3 text-2xl font-semibold sm:text-3xl">Where the pilot could improve</h1>
   <p className="mt-2 max-w-2xl text-sm leading-relaxed text-white/90">Review fabricated usage difficulties and prioritize practical improvements. These are demonstration results, not actual studio activity.</p>
  </header>
  <section aria-label="Privacy safeguards" className="rounded-xl border border-[#EADDE0] bg-white p-4">
   <h2 className="flex items-center gap-2 font-semibold text-[#351322]"><ShieldCheck className="size-5 text-[#800020]" aria-hidden="true"/>Privacy-safe demonstration</h2>
   <p className="mt-2 text-sm text-stone-600">No personal data, user commands, recordings, identifiers, contacts, IP addresses or customer records are collected. No telemetry or events are saved. Only synthetic categories with at least {summary.minVisibleEvents} fabricated events are shown, in broad count ranges. This is not a distinct-person threshold or a privacy guarantee for real usage.</p>
  </section>
  <section aria-label="Top synthetic friction categories">
   <div className="mb-3 flex items-center justify-between gap-3"><h2 className="text-lg font-semibold text-[#351322]">Top review priorities</h2><span className="rounded-full bg-[#F8EEF1] px-3 py-1 text-xs font-semibold text-[#800020]">Demo only</span></div>
   <div className="space-y-2">{summary.rows.length?summary.rows.map((r,i)=><article key={r.screen+":"+r.command+":"+r.outcome} className="rounded-xl border border-[#EADDE0] bg-white p-4">
    <div className="flex flex-wrap items-start justify-between gap-2">
     <div className="min-w-0"><p className="text-xs font-semibold text-stone-500">Priority {i+1} · {r.screen}</p><h3 className="mt-1 font-semibold text-[#351322]">{r.command}</h3><p className="text-sm text-stone-600">{r.outcome}</p></div>
     <div className="rounded-lg bg-[#F8EEF1] px-3 py-2 text-right"><p className="text-xs text-[#580F2B]">Synthetic events</p><p className="text-lg font-semibold tabular-nums text-[#800020]">{r.volume}</p></div>
    </div>
    <p className="mt-3 flex items-start gap-2 text-sm text-[#493A40]"><ChevronRight className="mt-0.5 size-4 shrink-0 text-[#800020]" aria-hidden="true"/><span>{r.suggestion}</span></p>
    <p className="mt-2 text-xs font-semibold text-stone-500">Needs review · no change applied</p>
   </article>):<p className="rounded-xl border p-4 text-sm text-stone-600">No synthetic priority categories are available.</p>}</div>
  </section>
  <section className="rounded-xl border border-[#EADDE0] bg-[#FCF8F9] p-4">
   <h2 className="flex items-center gap-2 font-semibold text-[#351322]"><ClipboardList className="size-5 text-[#800020]" aria-hidden="true"/>Next step</h2>
   <p className="mt-2 text-sm text-stone-600">A reviewer should reproduce a selected problem in an isolated test, compare evidence, and approve a separate improvement. Nothing is edited automatically. Real pilot feedback remains disabled until registration, legal and privacy review, voluntary consent, cohort safeguards, retention and secure launch approval.</p>
  </section>
 </main>;
}
