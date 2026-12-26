"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";

/** Reveal preserved homepage sections for incoming and native in-page links.
 * Ordinary fragments on other public pages retain their legacy behaviour. */
export function SiteFragmentLanding() {
  const pathname = usePathname();

  useEffect(() => {
    let frame = 0;
    const findTarget = (hash: string) => {
      if (!hash) return null;
      let id: string;
      try { id = decodeURIComponent(hash.slice(1)); } catch { return null; }
      const target = document.getElementById(id) ?? (pathname === "/" ? document.getElementById(({platform:"app",resources:"products"} as Record<string,string>)[id] ?? id) : null);
      return target?.closest("#main") ? target : null;
    };

    function reveal(target: HTMLElement) {
      let changed = false;
      const disclosures = new Set<HTMLDetailsElement>();
      const section = target.closest("[data-home-section]");
      const inner = section?.querySelector<HTMLDetailsElement>(":scope > details[data-home-disclosure]");
      if (inner) disclosures.add(inner);
      // An existing nested target (e.g. featured-ateliers) also opens its parent.
      for (let ancestor = target.closest<HTMLDetailsElement>("details[data-home-disclosure]"); ancestor; ancestor = ancestor.parentElement?.closest<HTMLDetailsElement>("details[data-home-disclosure]") ?? null) {
        disclosures.add(ancestor);
      }
      for (const disclosure of disclosures) {
        if (!disclosure.open) {
          disclosure.open = true;
          changed = true;
        }
      }
      return changed;
    }
    const settle = (hash: string, revealOnSettle = true) => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        frame = requestAnimationFrame(() => {
          const target = findTarget(hash);
          if (target && window.location.hash === hash) {
            if (revealOnSettle) reveal(target);
            target.scrollIntoView({ block: "start", behavior: "instant" });
          }
        });
      });
    };

    const onHash = () => {
      if (pathname !== "/") return;
      const hash = window.location.hash;
      const target = findTarget(hash);
      if (target && reveal(target)) settle(hash, false);
    };
    const onClick = (event: MouseEvent) => {
      if (pathname !== "/" || event.defaultPrevented || event.button !== 0 || event.metaKey || event.altKey || event.ctrlKey || event.shiftKey) return;
      const link = (event.target as Element | null)?.closest?.("a[href]") as HTMLAnchorElement | null;
      if (!link || link.target === "_blank" || link.hasAttribute("download")) return;
      const to = new URL(link.href, window.location.href);
      if (to.origin !== location.origin || to.pathname !== location.pathname || to.search !== location.search) return;
      const target = findTarget(to.hash);
      if (target && reveal(target)) settle(to.hash, false);
      // Don't intercept links or manage history; navigation is native.
    };

    // Initial and cross-page fragment navigation may happen before the
    // streamed target mounts. The two frames also account for layout.
    if (window.location.hash) settle(window.location.hash);
    window.addEventListener("hashchange", onHash);
    document.addEventListener("click", onClick);
    return () => {
      window.removeEventListener("hashchange", onHash);
      document.removeEventListener("click", onClick);
      cancelAnimationFrame(frame);
    };
  }, [pathname]);

  return null;
}
