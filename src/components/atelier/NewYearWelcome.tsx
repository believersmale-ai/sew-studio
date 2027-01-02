"use client";

import { useEffect, useState } from "react";
import * as Dialog from "@radix-ui/react-dialog";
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
  return (
    <Dialog.Root open onOpenChange={open => { if (!open) close(); }}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-[112] bg-[#28181f]/55"/>
        <Dialog.Content data-new-year-welcome className="fixed left-1/2 top-1/2 z-[113] max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-[29rem] -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-2xl border border-[#EAD9C2] bg-white shadow-2xl outline-none"
          onCloseAutoFocus={event => { event.preventDefault(); document.getElementById("studio-main")?.focus(); }}>
          <div className="relative bg-[#800020] px-5 pb-6 pt-5 text-white sm:px-6">
            <Dialog.Close aria-label="Dismiss New Year greeting" className="absolute right-2 top-2 grid size-11 place-items-center rounded-lg text-white hover:bg-white/15 focus-visible:outline-2 focus-visible:outline-white"><X className="size-5" aria-hidden="true"/></Dialog.Close>
            <div className="mb-3 flex items-center gap-2 pr-10 text-[#F3D79D]"><Sparkles className="size-6 shrink-0" aria-hidden="true"/><span className="text-xs font-semibold uppercase tracking-widest">A new year of opportunity</span></div>
            <Dialog.Title className="text-2xl font-semibold leading-tight sm:text-3xl">Happy New Year 2027</Dialog.Title>
          </div>
          <div className="space-y-4 p-5 sm:p-6">
            <Dialog.Description className="text-sm leading-relaxed text-[#51474B]">Thank you for being part of Sewsiness. May the year ahead bring creative excellence, continued growth and lasting success to your studio.</Dialog.Description>
            <div className="border-l-2 border-[#D6AF63] pl-3"><p className="text-sm font-semibold text-[#800020]">The Sewsiness Team</p><p className="text-xs text-stone-600">Design • Manage • Grow</p></div>
            <button type="button" onClick={close} className="min-h-11 w-full rounded-lg bg-[#800020] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#650019] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#800020]">Continue to studio</button>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
