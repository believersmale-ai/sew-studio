"use client";
import { useEffect } from "react";

// Ghana uses GMT year-round. Absolute instants also work for overseas
// visitors and cached PWA sessions without new cookies, flags or requests.
const starts = Date.parse("2027-01-01T00:00:00Z");
const ends = Date.parse("2027-01-08T00:00:00Z");
export function newYearActive(now: number): boolean {
  return now >= starts && now < ends;
}
export function SeasonalTheme() {
  useEffect(() => {
    const root = document.documentElement;
    let boundary: number | undefined;
    const sync = () => {
      const now = Date.now();
      root.toggleAttribute("data-sew-new-year", newYearActive(now));
      if (boundary !== undefined) window.clearTimeout(boundary);
      const next = now < starts ? starts : now < ends ? ends : null;
      if (next !== null) boundary = window.setTimeout(sync, Math.min(60_000, next - now));
    };
    sync();
    window.addEventListener("focus", sync);
    document.addEventListener("visibilitychange", sync);
    return () => {
      if (boundary !== undefined) window.clearTimeout(boundary);
      window.removeEventListener("focus", sync);
      document.removeEventListener("visibilitychange", sync);
      root.removeAttribute("data-sew-new-year");
    };
  }, []);
  return null;
}
export function NewYearGreeting({ variant }: { variant: "site" | "login" | "workspace" | "workspace-compact" }) {
  return <div className={"sew-new-year-greeting sew-new-year-" + variant}>
    <span className="sew-new-year-ornament" aria-hidden="true"/>
    <span><strong>Happy New Year 2027</strong>{variant === "site" && <span className="sew-new-year-message"> · A new year to design, manage and grow.</span>}</span>
    <span className="sew-new-year-ornament" aria-hidden="true"/>
  </div>;
}
