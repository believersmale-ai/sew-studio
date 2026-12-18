"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";

/** Reapply the initial section after a cross-page load or client navigation restores scroll. */
export function SiteFragmentLanding() {
  const pathname = usePathname();

  useEffect(() => {
    const hash = window.location.hash.slice(1);
    if (!hash) return;
    let id: string;
    try { id = decodeURIComponent(hash); } catch { return; }

    const settle = () => {
      const target = document.getElementById(id);
      if (window.location.hash.slice(1) === hash && target?.closest("#main")) {
        target.scrollIntoView({ block: "start", behavior: "instant" });
      }
    };
    // New-document and app-router navigations do not always scroll after the
    // target is mounted. Do not listen to later in-page hash changes or scrolls.
    let frame = requestAnimationFrame(() => { frame = requestAnimationFrame(settle); });
    return () => cancelAnimationFrame(frame);
  }, [pathname]);

  return null;
}
