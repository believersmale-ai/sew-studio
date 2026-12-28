"use client";
import { useEffect, useState } from "react";
import { ArrowRight } from "lucide-react";

function StartupBrand() {
  // Use the existing full-color transparent official asset, not a remade logo.
  return <img src="/brand/sewsiness-wordmark.png" alt="Sewsiness – Fashion Atelier Management" width={230} height={128} className="h-auto w-[230px] max-w-[70%] object-contain" decoding="async" fetchPriority="high" />;
}

export function FullScreenLoader() {
  const [slow,setSlow] = useState(false);
  useEffect(()=>{const timer=window.setTimeout(()=>setSlow(true),10000);return()=>window.clearTimeout(timer);},[]);
  return <main data-studio-startup="loading" className="flex min-h-dvh w-full flex-col items-center justify-center bg-[#FAF4EA] px-6 py-8 text-center text-[#35121D]">
    <StartupBrand />
    <div role="status" aria-label="Preparing your studio" className="mt-8 flex flex-col items-center">
      <p className="text-xl font-semibold tracking-tight text-[#580F2B]">{slow?"Still connecting to your studio":"Opening your studio"}</p>
      <div aria-hidden="true" className="mt-5 h-1 w-24 overflow-hidden rounded-full bg-[#DFCEC1]"><div data-startup-progress className="h-full w-1/2 animate-[loader-slide_1.1s_ease-in-out_infinite] rounded-full bg-[#A67B3A] motion-reduce:animate-none" /></div>
      <p className="mt-3 text-sm text-[#665057]">{slow?"Check your connection if this continues.":"Getting your workspace ready."}</p>
    </div>
    {slow&&<button type="button" onClick={()=>window.location.reload()} className="mt-5 min-h-11 rounded-lg border border-[#800020] px-5 text-sm font-semibold text-[#800020] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#800020]">Retry opening studio</button>}
  </main>;
}
export function StudioIntro({onContinue}:{onContinue:()=>void}) {
  return <main data-studio-startup="ready" className="flex min-h-dvh w-full flex-col bg-[#FAF4EA] text-[#35121D] lg:grid lg:grid-cols-[44%_56%]">
    <section className="flex flex-1 flex-col items-center justify-between gap-6 px-[max(1.5rem,env(safe-area-inset-left),env(safe-area-inset-right))] pb-[max(2rem,env(safe-area-inset-bottom))] pt-[max(2rem,env(safe-area-inset-top))] text-center lg:items-start lg:justify-center lg:gap-10 lg:px-[clamp(3rem,8vw,8rem)] lg:text-left">
      <StartupBrand />
      <div aria-hidden="true" className="h-[clamp(160px,32vh,360px)] w-full max-w-md rounded-[1.35rem] bg-[url(/atelier-login.jpg)] bg-cover bg-[65%_center] lg:hidden" />
      <div className="flex w-full max-w-sm flex-col items-center lg:items-start">
        <div aria-hidden="true" className="mb-4 h-px w-12 bg-[#A67B3A]" />
        <h1 className="text-[clamp(1.8rem,5vw,3rem)] font-semibold leading-tight tracking-tight text-[#580F2B]">Your atelier, in focus.</h1>
        <p className="mt-3 max-w-xs text-base leading-relaxed text-[#665057]">Orders, fittings and production, in one workspace.</p>
        <button type="button" onClick={onContinue} aria-label="Continue to sign in" className="mt-6 flex min-h-14 w-full max-w-xs items-center justify-between gap-4 rounded-xl bg-[#800020] px-5 py-3 text-base font-semibold text-white transition-colors hover:bg-[#6A001B] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#800020] motion-reduce:transition-none">
          <span>Enter your studio</span><ArrowRight aria-hidden="true" className="size-5 shrink-0"/>
        </button>
        <p className="mt-4 text-xs font-medium text-[#665057]">Design · Manage · Grow</p>
      </div>
    </section>
    <div aria-hidden="true" className="hidden min-h-dvh bg-[url(/atelier-login.jpg)] bg-cover bg-center lg:block" />
  </main>;
}
