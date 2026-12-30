"use client";

import { useEffect, useState } from "react";
import * as Dialog from "@radix-ui/react-dialog";
import { CalendarDays, X } from "lucide-react";
import { api } from "@/lib/api";
import { useAuth } from "@/stores/auth";
import { useNav } from "@/stores/nav";

type Reminder = { daysRemaining: number; trialEndsAt: string };
type ClaimResult = { reminder: Reminder | null };

// A repeated effect (e.g. Strict Mode) shares its pending request so it cannot
// consume the first response and leave the mounted reminder without content.
const pending = new Map<string, Promise<ClaimResult>>();
function claimToday(key: string) {
  const existing = pending.get(key);
  if (existing) return existing;
  const request = (async (): Promise<ClaimResult> => {
    // Do not send a write on normal studio visits. Only the server decides
    // whether the trial is eligible and has not been shown today.
    const check = await api<{ eligible: boolean }>("/api/plan/trial-reminder", { method: "GET" });
    if (check.eligible !== true) return { reminder: null };
    return api<ClaimResult>("/api/plan/trial-reminder", {
      method: "POST",
      headers: { "X-Sewsiness-Trial-Reminder": "open" },
      body: "{}",
    });
  })().finally(() => pending.delete(key));
  pending.set(key, request);
  return request;
}

const formatExpiry = (date: string) => new Intl.DateTimeFormat("en-GH", {
  dateStyle: "long",
  timeZone: "Africa/Accra",
}).format(new Date(date));

export function TrialUpgradeReminder() {
  const user = useAuth(s => s.user);
  const status = useAuth(s => s.status);
  const go = useNav(s => s.go);
  const key = status === "authenticated" && user?.role === "madam" && user.shopId && user.shop?.plan === "trial" && !user.mustChangePassword
    ? `${user.id}:${user.shopId}`
    : null;
  const [notice, setNotice] = useState<{ key: string; data: Reminder } | null>(null);

  useEffect(() => {
    setNotice(null);
    if (!key) return;
    let disposed = false;
    void claimToday(key).then(({ reminder }) => {
      if (disposed || !reminder || !Number.isInteger(reminder.daysRemaining) || reminder.daysRemaining < 1 ||
          reminder.daysRemaining > 14 || !Number.isFinite(Date.parse(reminder.trialEndsAt))) return;
      setNotice({ key, data: reminder });
    }).catch(() => { /* Keep the studio usable if the reminder cannot load. */ });
    return () => { disposed = true; };
  }, [key]);

  if (!key || !notice || notice.key !== key) return null;
  const { daysRemaining, trialEndsAt } = notice.data;
  const close = () => setNotice(null);
  const upgrade = () => {
    close();
    go("settings", { params: { settingsTab: "plan" } });
  };

  return (
    <Dialog.Root open onOpenChange={open => { if (!open) close(); }}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-[110] bg-[#28181f]/55" />
        <Dialog.Content
          data-trial-reminder
          className="fixed left-1/2 top-1/2 z-[111] max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-[29rem] -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-2xl border border-[#E8DDE0] bg-white p-5 shadow-2xl outline-none sm:p-6"
          onCloseAutoFocus={event => {
            event.preventDefault();
            document.getElementById("studio-main")?.focus();
          }}
        >
          <div className="mb-4 flex items-start justify-between gap-3">
            <div className="flex items-center gap-3">
              <span aria-hidden="true" className="grid size-11 shrink-0 place-items-center rounded-xl border border-[#E8D7AD] bg-[#FCF5E7] text-[#800020]">
                <CalendarDays className="size-5" strokeWidth={1.8} />
              </span>
              <p className="text-xs font-semibold uppercase tracking-[0.12em] text-[#800020]">Your studio plan</p>
            </div>
            <Dialog.Close aria-label="Dismiss trial reminder" className="grid size-11 shrink-0 place-items-center rounded-lg text-[#685C60] hover:bg-[#F8F2F4] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#800020]">
              <X className="size-5" aria-hidden="true" />
            </Dialog.Close>
          </div>
          <Dialog.Title className="text-xl font-semibold leading-tight text-[#2F151B]">
            Your free trial ends soon
          </Dialog.Title>
          <Dialog.Description className="mt-2 text-sm leading-relaxed text-[#685C60]">
            Review your available plans before the trial ends to continue using your studio tools.
          </Dialog.Description>
          <div className="mt-4 rounded-xl border border-[#EADFC4] bg-[#FCF7EC] px-4 py-3">
            <p className="text-lg font-semibold tabular-nums text-[#800020]">
              {daysRemaining} {daysRemaining === 1 ? "day" : "days"} left
            </p>
            <p className="mt-1 text-sm text-[#5E4D36]">Trial ends {formatExpiry(trialEndsAt)}.</p>
          </div>
          <p className="mt-4 text-sm leading-relaxed text-[#51474B]">
            Your records stay available. Choosing to review plans does not start a payment or change your trial.
          </p>
          <div className="mt-5 grid gap-2 sm:grid-cols-2">
            <button type="button" onClick={upgrade} className="min-h-11 rounded-lg bg-[#800020] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#650019] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#800020]">
              Upgrade plan
            </button>
            <Dialog.Close className="min-h-11 rounded-lg border border-[#D8C8CE] bg-white px-4 py-2.5 text-sm font-semibold text-[#51474B] hover:bg-[#FAF6F7] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#800020]">
              Remind me later
            </Dialog.Close>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
