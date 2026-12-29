"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";

/** Reveal preserved homepage sections for incoming and native in-page links.
 * Ordinary fragments on other public pages retain their legacy behaviour. */
export function SiteFragmentLanding() {
  const pathname = usePathname();

  useEffect(() => {
    let frame = 0;
    let lastHandledHash = window.location.hash;
    let pendingNativeClick: { from: string; to: string } | null = null;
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
    const settle = (hash: string, revealWhenTargetMounts = false) => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        frame = requestAnimationFrame(() => {
          const target = findTarget(hash);
          if (target && window.location.hash === hash) {
            if (revealWhenTargetMounts) reveal(target);
            target.scrollIntoView({ block: "start", behavior: "instant" });
          }
        });
      });
    };

    const onHash = (event: HashChangeEvent) => {
      if (pathname !== "/") return;
      const hash = window.location.hash;
      // A native hashchange may be queued behind a later navigation.
      // Ignore that stale event rather than reopening the wrong disclosure.
      if (new URL(event.newURL).hash !== hash) return;
      const click = pendingNativeClick;
      pendingNativeClick = null;
      const alreadyHandled = lastHandledHash === hash;
      lastHandledHash = hash;
      // The native click already revealed this exact navigation. Its delayed
      // hashchange is an acknowledgement, not a second command to open.
      // This preserves a manual close between click and hashchange.
      if (click && click.from === new URL(event.oldURL).hash && click.to === hash) return;
      if (alreadyHandled) return;
      const target = findTarget(hash);
      if (target && reveal(target)) settle(hash);
    };
    const onClick = (event: MouseEvent) => {
      if (pathname !== "/" || event.defaultPrevented || event.button !== 0 || event.metaKey || event.altKey || event.ctrlKey || event.shiftKey) return;
      const link = (event.target as Element | null)?.closest?.("a[href]") as HTMLAnchorElement | null;
      if (!link || link.target === "_blank" || link.hasAttribute("download")) return;
      const to = new URL(link.href, window.location.href);
      if (to.origin !== location.origin || to.pathname !== location.pathname || to.search !== location.search) return;
      const target = findTarget(to.hash);
      if (!target) return;
      // Reveal on the click so the native fragment scroll sees expanded
      // content. Remember this exact transition so hashchange cannot reopen
      // it after the visitor closes it manually. Same-fragment links need
      // their own explicit reveal because they emit no hashchange.
      const from = window.location.hash;
      if (to.hash !== from) pendingNativeClick = { from, to: to.hash };
      if (reveal(target)) settle(to.hash);
      // Don't intercept links or manage history; navigation is native.
    };

    // Resolve a mounted initial target once, before the delayed scroll.
    // Only a target that wasn't mounted yet needs a deferred reveal. This
    // preserves the user's native close if it occurs between layout frames.
    if (window.location.hash) {
      const hash = window.location.hash;
      const target = findTarget(hash);
      if (target) reveal(target);
      settle(hash, !target);
    }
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
