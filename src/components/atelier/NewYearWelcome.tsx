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
  // A floating notice never blocks the workspace, steals focus, or adds a dimmer.
  return createPortal(
    <div className="pointer-events-none fixed inset-x-0 top-[max(0.5rem,env(safe-area-inset-top))] z-[113] flex justify-center px-2 sm:justify-end sm:px-4">
      <section data-new-year-welcome aria-label="New Year notification" className="pointer-events-auto flex w-full max-w-[27rem] items-start gap-3 overflow-hidden rounded-2xl border border-[#E7D7BE] bg-white px-3.5 py-3 shadow-[0_8px_28px_#28181f26] sm:px-4">
        <div className="mt-0.5 grid size-10 shrink-0 place-items-center rounded-xl bg-[#800020] text-[#F3D79D]" aria-hidden="true">
          <Sparkles className="size-5"/>
        </div>
        <div role="status" aria-live="polite" className="min-w-0 flex-1">
          <p className="text-[10px] font-semibold uppercase tracking-wider text-[#800020]">Sewsiness · New Year greeting</p>
          <h2 className="mt-0.5 text-base font-semibold leading-tight text-[#2F151B] sm:text-lg">Happy New Year 2027</h2>
          <p className="mt-1 text-xs leading-relaxed text-[#51474B] sm:text-sm">Wishing your studio creative excellence, growth and lasting success.</p>
          <p className="mt-1 text-xs font-semibold text-[#800020]">The Sewsiness Team</p>
        </div>
        <button type="button" aria-label="Dismiss New Year greeting" onClick={close} className="-mr-1 -mt-1 grid size-11 shrink-0 place-items-center rounded-lg text-[#685C60] hover:bg-[#F8F2F4] focus-visible:outline-2 focus-visible:outline-[#800020]"><X className="size-5" aria-hidden="true"/></button>
      </section>
    </div>, document.body
  );
}
