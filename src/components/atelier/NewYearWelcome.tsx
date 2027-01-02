"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { Sparkles, X } from "lucide-react";
import { newYearActive } from "@/components/SeasonalTheme";
import { useAuth } from "@/stores/auth";

// A greeting is only remembered on the current device, never sent to the server.
const dismissed = new Set<string>();
function wasDismissed(key: string) {
  if (dismissed.has(key)) return true;
  try { return localStorage.getItem(key) === "1"; } catch { return false; }
}

export function NewYearWelcome() {
  const user = useAuth(s => s.user);
  const status = useAuth(s => s.status);
  const key = status === "authenticated" && user?.id && user.shopId && !user.mustChangePassword
    ? "sew:welcome:2027:" + user.id : null;
  const [visible, setVisible] = useState<string | null>(null);
  useEffect(() => {
    setVisible(null);
    if (!key || !newYearActive(Date.now()) || wasDismissed(key)) return;
    const sync = () => {
      if (!newYearActive(Date.now()) || wasDismissed(key)) { setVisible(null); return; }
      // Never obscure a password, trial, or other workflow dialog.
      const otherDialog = Array.from(document.querySelectorAll<HTMLElement>('[role="dialog"]:not([data-new-year-welcome])'))
        .some(el => el.getClientRects().length > 0 && getComputedStyle(el).visibility !== "hidden");
      setVisible(otherDialog ? null : key);
    };
    const timer = window.setTimeout(sync, 650);
    const interval = window.setInterval(sync, 1000);
    window.addEventListener("focus", sync);
    window.addEventListener("storage", sync);
    document.addEventListener("visibilitychange", sync);
    return () => {
      window.clearTimeout(timer);
      window.clearInterval(interval);
      window.removeEventListener("focus", sync);
      window.removeEventListener("storage", sync);
      document.removeEventListener("visibilitychange", sync);
    };
  }, [key]);
  if (!key || visible !== key || !newYearActive(Date.now())) return null;
  const close = () => {
    dismissed.add(key);
    try { localStorage.setItem(key, "1"); } catch { /* in-memory fallback */ }
    setVisible(null);
  };
  // A prominent floating card above the workspace, without a dimmer or focus trap.
  return createPortal(
    <div className="pointer-events-none fixed inset-0 z-[113] grid place-items-center p-3 sm:p-5">
      <section data-new-year-welcome aria-label="New Year notification" className="pointer-events-auto relative w-full max-w-[29rem] max-h-[calc(100dvh-1.5rem)] overflow-y-auto overscroll-contain rounded-2xl border border-[#E7D7BE] bg-white shadow-[0_14px_60px_#28181f40]">
        <div className="relative bg-[#800020] px-5 pb-5 pt-5 text-white sm:px-6">
          <button type="button" aria-label="Dismiss New Year greeting" onClick={close} className="absolute right-2 top-2 grid size-11 shrink-0 place-items-center rounded-lg text-white hover:bg-white/15 focus-visible:outline-2 focus-visible:outline-white"><X className="size-5" aria-hidden="true"/></button>
          <div className="mb-3 flex items-center gap-2 pr-10 text-[#F3D79D]"><Sparkles className="size-6 shrink-0" aria-hidden="true"/><p className="text-xs font-semibold uppercase tracking-widest">A new year of opportunity</p></div>
          <h2 className="text-2xl font-semibold leading-tight sm:text-3xl">Happy New Year 2027</h2>
        </div>
        <div className="space-y-4 p-5 sm:p-6">
          <div role="status" aria-live="polite" className="space-y-3">
            <p className="text-sm leading-relaxed text-[#51474B]">Thank you for being part of the Sewsiness community. May 2027 bring fresh inspiration, beautiful creations, thriving businesses and rewarding opportunities to you and your team.</p>
            <p className="text-sm leading-relaxed text-[#51474B]">Here’s to designing with confidence, managing with ease and growing together throughout the year.</p>
            <div className="border-l-2 border-[#D6AF63] pl-3">
              <p className="text-sm font-semibold text-[#800020]">The Sewsiness Team</p>
              <p className="text-xs text-stone-600">Design • Manage • Grow</p>
            </div>
          </div>
          <button type="button" onClick={close} className="min-h-11 w-full rounded-lg bg-[#800020] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#650019] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#800020]">Continue to studio</button>
        </div>
      </section>
    </div>, document.body
  );
}
