"use client";

import { useEffect } from "react";
import { toast } from "sonner";
import { useAuth } from "@/stores/auth";
import {
  STUDIO_ACTIVITY_SYNC_MS,
  STUDIO_IDLE_CHECK_MS,
  studioIdleState,
} from "@/lib/studio-idle";

const ACTIVITY_EVENTS = [
  "pointermove", "pointerdown", "keydown", "wheel", "touchstart", "click",
] as const;

/** Never let timer throttling in an installed app extend the idle deadline. */
export function useIdleLogout(enabled: boolean) {
  useEffect(() => {
    if (!enabled) return;
    let lastActivity = Date.now();
    let lastAttempt = -Infinity;
    let registered = false;
    let changed = false;
    let requestPending = false;
    let closed = false;
    let warned = false;
    let warning: string | number | undefined;
    const abort = new AbortController();

    const dismissWarning = () => {
      if (warning !== undefined) toast.dismiss(warning);
      warning = undefined;
    };
    function expire() {
      if (closed) return;
      closed = true;
      dismissWarning();
      // Private screens disappear before waiting for a network response.
      void useAuth.getState().logout("idle");
      toast.info("Signed out after inactivity. Sign in to continue.");
    }
    function checkIdle(): boolean {
      if (closed) return true;
      const state = studioIdleState(lastActivity, Date.now());
      if (state === "expired") {
        expire();
        return true;
      }
      if (document.visibilityState === "visible" && state === "warning" && !warned) {
        warned = true;
        warning = toast.warning("You’ll be signed out soon. Save your work or tap the screen to stay signed in.");
      }
      return false;
    }
    function sync() {
      if (closed || document.visibilityState !== "visible" || requestPending ||
          (registered && !changed) || Date.now() - lastAttempt < STUDIO_ACTIVITY_SYNC_MS) return;
      const reportInteraction = changed;
      changed = false;
      lastAttempt = Date.now();
      requestPending = true;
      void fetch("/api/auth/studio-activity", {
        method: "POST",
        credentials: "same-origin",
        cache: "no-store",
        headers: { "X-Sewsiness-Studio": reportInteraction ? "interaction" : "start" },
        signal: abort.signal,
      }).then(response => {
        if (closed) return;
        if (response.status === 401) expire();
        else if (response.status === 204) registered = true;
        else changed ||= reportInteraction;
      }).catch(() => { changed ||= reportInteraction; })
        .finally(() => { requestPending = false; });
    }
    function markActive(event: Event) {
      // A focus change, programmatic control, or background refresh isn't a gesture.
      if (!event.isTrusted || document.visibilityState !== "visible" || checkIdle()) return;
      lastActivity = Date.now();
      changed = true;
      warned = false;
      dismissWarning();
      sync();
    }
    function onResume() {
      if (document.visibilityState === "visible" && !checkIdle()) sync();
    }

    ACTIVITY_EVENTS.forEach(evt =>
      window.addEventListener(evt, markActive, { passive: true, capture: true }));
    document.addEventListener("visibilitychange", onResume);
    ["pageshow", "focus", "online"].forEach(evt => window.addEventListener(evt, onResume));
    const interval = window.setInterval(() => { if (!checkIdle()) sync(); }, STUDIO_IDLE_CHECK_MS);
    onResume();

    return () => {
      closed = true;
      abort.abort();
      dismissWarning();
      ACTIVITY_EVENTS.forEach(evt => window.removeEventListener(evt, markActive, true));
      document.removeEventListener("visibilitychange", onResume);
      ["pageshow", "focus", "online"].forEach(evt => window.removeEventListener(evt, onResume));
      window.clearInterval(interval);
    };
  }, [enabled]);
}
