"use client";

import { useEffect, useState } from "react";
import { ArrowRight } from "lucide-react";

/** One consistent, public-facing brand treatment; no session or studio data. */
function StartupFrame({ children, loading = false }: { children: React.ReactNode; loading?: boolean }) {
  return (
    <main
      data-studio-startup={loading ? "loading" : "ready"}
      className={"relative isolate flex min-h-dvh w-full flex-col items-center overflow-hidden bg-[#580F2B] px-[max(1.5rem,env(safe-area-inset-left),env(safe-area-inset-right))] pt-[max(2rem,env(safe-area-inset-top))] pb-[max(2rem,env(safe-area-inset-bottom))] text-white " + (loading ? "justify-center" : "justify-between")}
    >
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 -z-20 bg-[url(/atelier-login.jpg)] bg-cover bg-[62%_center] lg:left-[42%] lg:bg-center" />
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 -z-10 bg-[linear-gradient(180deg,rgba(40,7,19,.82)_0%,rgba(40,7,19,.37)_40%,rgba(40,7,19,.94)_77%,#280713_100%)] lg:bg-[linear-gradient(90deg,#280713_0%,#280713_36%,rgba(40,7,19,.85)_53%,rgba(40,7,19,.15)_100%)]" />
      <div className={"flex w-full max-w-6xl min-w-0 flex-1 flex-col " + (loading ? "items-center justify-center" : "items-center justify-between lg:items-start")}>
        {children}
      </div>
    </main>
  );
}

function StartupBrand() {
  return (
    <div role="img" aria-label="Sewsiness" className="inline-flex items-center gap-3 text-left">
      {/* Static local asset: no responsive optimizer request can change or abort
          its source during the loading-to-gateway transition. */}
      <img src="/brand/sewsiness-mark.png" alt="" width={32} height={72} className="h-[72px] w-auto shrink-0 drop-shadow-[0_2px_4px_rgba(20,0,5,.65)]" decoding="async" fetchPriority="high" />
      <div aria-hidden="true">
        <p className="font-serif text-[2rem] font-semibold leading-none tracking-tight text-[#F2D49A]">Sewsiness</p>
        <p className="mt-1 text-[.65rem] font-medium leading-tight tracking-wide text-[#FFF4F0]">Fashion Atelier Management</p>
      </div>
    </div>
  );
}

export function FullScreenLoader() {
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    const timer = window.setTimeout(() => setSlow(true), 10_000);
    return () => window.clearTimeout(timer);
  }, []);
  return (
    <StartupFrame loading>
      <StartupBrand />
      <div role="status" aria-label="Preparing your studio" className="mt-8 flex flex-col items-center text-center">
        <p className="text-xs font-semibold tracking-[0.2em] text-[#F2D49A]">STUDIO WORKSPACE</p>
        <p className="mt-3 font-sans text-2xl font-semibold tracking-tight text-white! sm:text-3xl">
          {slow ? "Still connecting to your studio" : "Opening your studio"}
        </p>
        <div aria-hidden="true" className="mt-6 h-1 w-24 overflow-hidden rounded-full bg-white/25">
          <div data-startup-progress className="h-full w-1/2 animate-[loader-slide_1.1s_ease-in-out_infinite] rounded-full bg-[#E6C58D] motion-reduce:animate-none" />
        </div>
        <p className="mt-4 text-sm text-[#F5E4D2]"> {slow ? "Check your connection if this continues." : "Getting your workspace ready."} </p>
      </div>
      {slow && <button type="button" onClick={() => window.location.reload()} className="mt-5 min-h-11 rounded-lg border border-[#E6C58D]/70 px-5 text-sm font-semibold text-[#F2D49A] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#E6C58D]">Retry opening studio</button>}
    </StartupFrame>
  );
}

/** The installed-app gateway. A verified session bypasses it in AuthGate. */
export function StudioIntro({ onContinue }: { onContinue: () => void }) {
  return (
    <StartupFrame>
      <StartupBrand />
      <section className="mt-16 flex w-full max-w-sm flex-col items-center text-center lg:my-auto lg:items-start lg:text-left">
        <div aria-hidden="true" className="mb-5 h-px w-14 bg-[#E6C58D]" />
        <h1 className="mt-3 font-sans text-[clamp(2rem,8vw,3.5rem)] font-semibold leading-[1.08] tracking-tight text-white!">Your atelier, in focus.</h1>
        <p className="mt-4 max-w-sm text-base leading-relaxed text-[#FFF4F0] sm:text-lg">
          Orders, fittings and production, in one workspace.
        </p>
        <button type="button" onClick={onContinue} aria-label="Continue to sign in"
          className="mt-6 flex min-h-14 w-full max-w-xs items-center justify-between gap-4 rounded-xl border border-[#F2D49A] bg-[#E6C58D] px-5 py-3 text-base font-semibold text-[#35121D] shadow-[0_8px_24px_rgba(0,0,0,.2)] transition-colors hover:bg-[#F2D49A] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-white motion-reduce:transition-none">
          <span>Enter your studio</span><ArrowRight aria-hidden="true" className="size-5 shrink-0" />
        </button>
        <p className="mt-4 text-xs text-[#F5E4D2]">Design · Manage · Grow</p>
      </section>
    </StartupFrame>
  );
}
