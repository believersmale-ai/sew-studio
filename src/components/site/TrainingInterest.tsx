"use client";

import { SignupLegalLinks } from "@/components/site/SignupLegalLinks";

import { useRef, useState, type FormEvent } from "react";
import { ArrowRight, CheckCircle2, GraduationCap, Users, Scissors, ShieldCheck, Loader2 } from "lucide-react";

const programmes = [
  { id: "free", label: "Free training", description: "Explore fashion skills and business development opportunities.", icon: GraduationCap },
  { id: "staff", label: "New staff training", description: "Build confidence in professional atelier workflows and workplace skills.", icon: Users },
  { id: "dressmaker", label: "Dressmaker training", description: "Develop practical dressmaking skills and improve your craft.", icon: Scissors },
] as const;
const field = "mt-2 block min-h-12 w-full rounded-xl border border-[#DDCFD3] bg-white px-4 py-3 text-base text-[#35121D] placeholder:text-stone-400 focus:border-[#800020] focus:outline-none focus:ring-4 focus:ring-[#800020]/10";

export function TrainingInterest() {
  const [category, setCategory] = useState("");
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState("");
  const submitting = useRef(false);
  const selected = programmes.find(p => p.id === category);

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (submitting.current) return;
    const data = new FormData(e.currentTarget);
    submitting.current = true;
    setBusy(true);
    setError("");
    try {
      const res = await fetch("/api/public/training-interest", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...Object.fromEntries(data), category, consent: data.get("consent") === "on" }),
      });
      const result = await res.json();
      if (!res.ok || result.ok !== true) throw new Error(result.error || "Unable to register. Please try again.");
      setDone(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Please try again.");
    } finally {
      submitting.current = false;
      setBusy(false);
    }
  }

  return (
    <section id="register-interest" aria-labelledby="training-interest-heading" className="scroll-mt-24 overflow-hidden rounded-3xl border border-[#E6D6D8] bg-white shadow-[0_18px_60px_rgba(59,10,24,.07)] lg:grid lg:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
      <aside className="relative overflow-hidden bg-[#4C0920] p-7 text-white sm:p-10">
        <div aria-hidden="true" className="pointer-events-none absolute -right-28 -top-28 size-80 rounded-full border border-white/10" />
        <div className="relative">
          <GraduationCap aria-hidden="true" className="mb-6 size-10 text-[#E5C488]" />
          <p className="text-xs font-semibold uppercase tracking-[.2em] text-[#E5C488]">Sewsiness Academy</p>
          <h2 id="training-interest-heading" className="mt-4 font-[family-name:var(--font-serif)] text-4xl font-semibold leading-tight sm:text-5xl">Invest in your craft.</h2>
          <p className="mt-4 text-sm leading-7 text-white/80">Take the next step in your fashion career. Register your interest in training designed for aspiring and practising fashion professionals.</p>
          <div className="mt-8 border-t border-white/20 pt-6">
            <h3 className="text-sm font-semibold text-[#E5C488]">What happens next?</h3>
            <ol className="mt-4 space-y-4 text-sm leading-6 text-white/85">
              {["Choose your preferred training.", "Submit your contact details.", "The training team can contact you when opportunities become available."].map((item,i)=><li key={item} className="flex gap-3"><span className="grid size-7 shrink-0 place-items-center rounded-full border border-[#E5C488]/50 text-xs text-[#E5C488]">{i+1}</span><span>{item}</span></li>)}
            </ol>
          </div>
          <p className="mt-8 flex items-center gap-2 text-xs text-white/75"><ShieldCheck aria-hidden="true" className="size-4 text-[#E5C488]"/> No studio account required</p>
        </div>
      </aside>
      <div className="min-w-0 p-5 sm:p-9 lg:p-10">
        {done ? <div role="status" className="flex min-h-80 flex-col items-center justify-center text-center">
          <CheckCircle2 className="size-14 text-emerald-700" aria-hidden="true"/>
          <h3 className="mt-5 text-2xl font-semibold text-[#35121D]">Interest registered</h3>
          <p className="mt-3 max-w-md text-sm leading-7 text-[#6F565D]">Thank you for your interest in {selected?.label.toLowerCase()}. Your details have been recorded. Training dates and admission are subject to confirmation.</p>
          <button type="button" onClick={()=>{setDone(false);setCategory("");setError("");}} className="mt-6 min-h-12 rounded-full border border-[#800020] px-6 text-sm font-semibold text-[#800020]">Register another interest</button>
        </div> : <>
          <p className="text-xs font-semibold uppercase tracking-widest text-[#800020]">Training interest form</p>
          <h3 className="mt-2 text-2xl font-semibold text-[#35121D] sm:text-3xl">Start your learning journey</h3>
          <p className="mt-2 text-sm text-[#6F565D]">Fields marked * are required.</p>
          <form onSubmit={submit} className="mt-7 space-y-7" aria-busy={busy}>
            <fieldset disabled={busy} className="min-w-0 space-y-7">
              <fieldset>
                <legend className="text-base font-semibold text-[#35121D]">01 · Select your training *</legend>
                <div className="mt-3 grid gap-3 xl:grid-cols-3">
                  {programmes.map(({id,label,description,icon:Icon})=><label key={id} className={`relative flex cursor-pointer flex-col gap-2 rounded-2xl border p-4 transition focus-within:ring-2 focus-within:ring-[#800020] ${category===id?"border-[#800020] bg-[#FBF1F4]":"border-[#E6D6D8] hover:border-[#B98B9A]"}`}>
                    <div className="flex items-center justify-between"><Icon className="size-6 text-[#800020]" aria-hidden="true"/><input type="radio" required name="category" value={id} checked={category===id} onChange={()=>setCategory(id)} className="size-4 accent-[#800020]"/></div>
                    <span className="font-semibold text-[#35121D]">{label}</span><span className="text-xs leading-5 text-[#6F565D]">{description}</span>
                  </label>)}
                </div>
              </fieldset>
              <fieldset className="border-t border-[#EEE3E6] pt-6">
                <legend className="pr-3 text-base font-semibold text-[#35121D]">02 · Your contact details</legend>
                <p className="mb-3 text-xs leading-5 text-[#6F565D]">Use your own contact details. If you are under 18, ask your parent or guardian to contact the Academy first. Do not send identity documents, health information, or another person’s private details here.</p>
                <div className="grid gap-5 sm:grid-cols-2">
                  <label className="text-sm font-medium text-[#35121D]">Full name *<input className={field} name="fullName" required minLength={2} maxLength={120} autoComplete="name" placeholder="First and last name"/></label>
                  <label className="text-sm font-medium text-[#35121D]">Email address *<input className={field} name="email" type="email" required maxLength={254} autoComplete="email" placeholder="you@example.com"/></label>
                  <label className="text-sm font-medium text-[#35121D]">Phone / WhatsApp <span className="font-normal text-stone-500">(optional)</span><input className={field} name="phone" type="tel" maxLength={30} autoComplete="tel" placeholder="+233 00 000 0000"/></label>
                  <label className="text-sm font-medium text-[#35121D]">Town / Country <span className="font-normal text-stone-500">(optional)</span><input className={field} name="location" maxLength={120} placeholder="e.g. Accra, Ghana"/></label>
                </div>
              </fieldset>
              <input name="website" className="hidden" tabIndex={-1} autoComplete="off" aria-hidden="true"/>
              <div className="rounded-xl border border-[#E6D6D8] bg-[#FCF8F9] p-4">
                <label className="flex items-start gap-3 text-sm leading-6 text-[#5B414A]"><input type="checkbox" name="consent" required className="mt-1 size-4 shrink-0 accent-[#800020]"/><span>I agree to be contacted about this training interest only. This is not consent to promotional marketing or AI use. *</span></label>
              </div>
            </fieldset>
            {error && <p role="alert" className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800">{error}</p>}
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <p className="text-xs leading-5 text-[#6F565D]">Registering interest does not reserve a place or require payment. See our <a href="/privacy" target="_blank" rel="noopener noreferrer" className="font-semibold underline">Privacy Policy</a> for how we use your details.</p>
              <SignupLegalLinks />
              <button type="submit" disabled={busy} className="inline-flex min-h-12 shrink-0 items-center justify-center gap-2 rounded-full bg-[#800020] px-6 text-sm font-semibold text-white hover:bg-[#650019] focus-visible:ring-4 focus-visible:ring-[#800020]/30 disabled:opacity-60">{busy?<><Loader2 className="size-4 animate-spin"/>Submitting…</>:<>Register my interest <ArrowRight className="size-4" aria-hidden="true"/></>}</button>
            </div>
          </form>
        </>}
      </div>
    </section>
  );
}
