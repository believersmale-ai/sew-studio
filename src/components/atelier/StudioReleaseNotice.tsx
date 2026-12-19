"use client";

import { useEffect, useState } from "react";
import { CleanButton } from "./clean/WorkspaceUI";

const CHECK_INTERVAL_MS = 5 * 60 * 1000;

export function StudioReleaseNotice({ release }: { release: string | null }) {
  const [update, setUpdate] = useState(false);

  useEffect(() => {
    if (!release || update) return;
    let stopped = false;
    let pending: AbortController | undefined;
    async function check() {
      if (pending || stopped || document.visibilityState !== "visible") return;
      const controller = new AbortController();
      pending = controller;
      const timeout = window.setTimeout(() => controller.abort(), 8000);
      try {
        const response = await fetch("/api/studio-release", {
          credentials: "omit",
          cache: "no-store",
          redirect: "error",
          signal: controller.signal,
        });
        if (!response.ok) return;
        const { release: latest } = await response.json() as { release?: unknown };
        if (!controller.signal.aborted && !stopped && typeof latest === "string" && /^[a-zA-Z0-9_-]{1,128}$/.test(latest) && latest !== release) {
          setUpdate(true);
        }
      } catch {
        // Network errors should never interrupt current work.
      } finally {
        window.clearTimeout(timeout);
        pending = undefined;
      }
    }

    const poll = window.setInterval(check, CHECK_INTERVAL_MS);
    document.addEventListener("visibilitychange", check);
    window.addEventListener("online", check);
    void check();
    return () => {
      stopped = true;
      pending?.abort();
      window.clearInterval(poll);
      document.removeEventListener("visibilitychange", check);
      window.removeEventListener("online", check);
    };
  }, [release, update]);

  if (!update) return null;
  return (
    <aside aria-label="Studio update" className="mx-3 mt-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#EADDD9] bg-white px-3 py-2 text-sm text-[#30272A] md:mx-6">
      <p role="status"><strong>Studio update ready.</strong> Save any open work before reloading.</p>
      <CleanButton variant="outline" onClick={() => window.location.reload()}>Reload Studio</CleanButton>
    </aside>
  );
}
