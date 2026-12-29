"use client";
import { useEffect, useState } from "react";
import { ArrowRight } from "lucide-react";

function StartupBrand() {
  // Existing original full-color transparent logo; no opaque logo plate.
  return <img src="/brand/sewsiness-wordmark.png" alt="Sewsiness – Fashion Atelier Management" width={230} height={128} className="h-auto w-[230px] max-w-[75%] object-contain" decoding="async" fetchPriority="high" />;
}

export function FullScreenLoader() {
  const [slow,setSlow] = useState(false);
  useEffect(()=>{const timer=window.setTimeout(()=>setSlow(true),10000);return()=>window.clearTimeout(timer);},[]);
  return <main data-studio-startup="loading" className="relative isolate flex min-h-dvh w-full flex-col items-center justify-center overflow-hidden bg-[#FAF4EA] px-6 py-8 text-center text-[#35121D]">
    <div aria-hidden="true" className="absolute inset-0 -z-20 bg-[url(/atelier-login.jpg)] bg-cover bg-[65%_center] lg:bg-center" />
    <div aria-hidden="true" className="absolute inset-0 -z-10 bg-[radial-gradient(ellipse_at_center,rgba(250,244,234,.98)_0%,rgba(250,244,234,.92)_28%,rgba(250,244,234,.56)_47%,rgba(250,244,234,.04)_82%)]" />
    <StartupBrand />
    <div role="status" aria-label="Preparing your studio" className="mt-8 flex flex-col items-center">
      <p className="text-xl font-semibold tracking-tight text-[#580F2B]">{slow?"Still connecting to your studio":"Opening your studio"}</p>
      <div aria-hidden="true" className="mt-5 h-1 w-24 overflow-hidden rounded-full bg-[#DFCEC1]"><div data-startup-progress className="h-full w-1/2 animate-[loader-slide_1.1s_ease-in-out_infinite] rounded-full bg-[#A67B3A] motion-reduce:animate-none" /></div>
      <p className="mt-3 text-sm text-[#35121D]">{slow?"Check your connection if this continues.":"Getting your workspace ready."}</p>
    </div>
    {slow&&<button type="button" onClick={()=>window.location.reload()} className="mt-5 min-h-11 rounded-lg border border-[#800020] bg-[#FAF4EA]/85 px-5 text-sm font-semibold text-[#800020] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#800020]">Retry opening studio</button>}
  </main>;
}
export function StudioIntro({onContinue}:{onContinue:()=>void}) {
  return <main data-studio-startup="ready" className="relative isolate flex min-h-dvh w-full flex-col overflow-hidden bg-[#FAF4EA] text-[#35121D]">
    <div aria-hidden="true" className="absolute inset-0 -z-20 bg-[url(/atelier-login.jpg)] bg-cover bg-[63%_center] lg:bg-center" />
    {/* Local light gradients guarantee logo/copy legibility while keeping the
        main portrait and fabric detail full-frame, free from an opaque card. */}
    <div aria-hidden="true" className="absolute inset-0 -z-10 bg-[linear-gradient(180deg,rgba(250,244,234,.97)_0%,rgba(250,244,234,.88)_14%,rgba(250,244,234,.10)_35%,rgba(250,244,234,0)_53%,rgba(250,244,234,.76)_69%,rgba(250,244,234,.96)_81%,rgba(250,244,234,.98)_100%)] lg:bg-[linear-gradient(90deg,rgba(250,244,234,.98)_0%,rgba(250,244,234,.95)_28%,rgba(250,244,234,.78)_39%,rgba(250,244,234,.1)_59%,rgba(250,244,234,0)_72%)]" />
    <section className="mx-auto flex w-full max-w-6xl flex-1 flex-col items-center justify-between gap-8 px-[max(1.5rem,env(safe-area-inset-left),env(safe-area-inset-right))] pb-[max(2rem,env(safe-area-inset-bottom))] pt-[max(2rem,env(safe-area-inset-top))] text-center lg:items-start lg:justify-center lg:gap-9 lg:text-left">
      <StartupBrand />
      <div className="flex w-full max-w-sm flex-col items-center lg:items-start">
        <div aria-hidden="true" className="mb-4 h-px w-12 bg-[#A67B3A]" />
        <h1 className="text-[clamp(1.8rem,5vw,3rem)] font-semibold leading-tight tracking-tight text-[#580F2B]">Your atelier, in focus.</h1>
        <p className="mt-3 max-w-xs text-base leading-relaxed text-[#35121D]">Orders, fittings and production, in one workspace.</p>
        <button type="button" onClick={onContinue} aria-label="Continue to sign in" className="mt-6 flex min-h-14 w-full max-w-xs items-center justify-between gap-4 rounded-xl bg-[#800020] px-5 py-3 text-base font-semibold text-white transition-colors hover:bg-[#6A001B] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#800020] motion-reduce:transition-none">
          <span>Enter your studio</span><ArrowRight aria-hidden="true" className="size-5 shrink-0"/>
        </button>
      </div>
    </section>
  </main>;
}
