"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";

/**
 * Flashform-inspired chapter entrances on otherwise normal browser scrolling.
 * No wheel interception or artificial scroll container. The HTML is fully
 * visible before hydration, with JavaScript disabled, or with reduced motion.
 */
export function EditorialScroll() {
  const pathname = usePathname();
  useEffect(() => {
    const doc = document.documentElement;
    const main = document.getElementById("main");
    if (!main) return;
    const motionPreference = window.matchMedia("(prefers-reduced-motion: reduce)");
    let observer: IntersectionObserver | undefined;
    let frame = 0;
    let targets: HTMLElement[] = [];
    const progress = document.querySelector<HTMLElement>("[data-editorial-progress]");
    const updateProgress = () => {
      frame = 0;
      const max = Math.max(0, doc.scrollHeight - doc.clientHeight);
      const value = max ? Math.min(1, Math.max(0, window.scrollY / max)) : 0;
      progress?.style.setProperty("--editorial-scroll-progress", String(value));
    };
    const scheduleProgress = () => {
      if (!frame) frame = requestAnimationFrame(updateProgress);
    };
    const clear = () => {
      observer?.disconnect();
      observer = undefined;
      window.removeEventListener("scroll", scheduleProgress);
      window.removeEventListener("resize", scheduleProgress);
      if (frame) cancelAnimationFrame(frame);
      frame = 0;
      delete doc.dataset.sewEditorialScroll;
      progress?.style.removeProperty("--editorial-scroll-progress");
      for (const element of targets) delete element.dataset.editorialEntered;
      targets = [];
    };
    const enable = () => {
      clear();
      if (motionPreference.matches) return;
      doc.dataset.sewEditorialScroll = "true";
      // Only section headings and supplemental photographic frames; don't animate
      // checkout/payment controls, forms, or the established interactive carousel.
      const headings = Array.from(main.querySelectorAll<HTMLElement>("section[id]"))
        .map(section => section.querySelector<HTMLElement>("h2, h3"))
        .filter((element): element is HTMLElement => element !== null);
      targets = [...new Set([...headings, ...main.querySelectorAll<HTMLElement>("[data-editorial-photo]")])];
      if ("IntersectionObserver" in window) {
        observer = new IntersectionObserver(entries => {
          for (const entry of entries) {
            if (entry.isIntersecting) {
              (entry.target as HTMLElement).dataset.editorialEntered = "true";
              observer?.unobserve(entry.target);
            }
          }
        }, { threshold: .12, rootMargin: "0px 0px -5% 0px" });
        for (const target of targets) observer.observe(target);
      }
      window.addEventListener("scroll", scheduleProgress, { passive: true });
      window.addEventListener("resize", scheduleProgress, { passive: true });
      scheduleProgress();
    };
    enable();
    motionPreference.addEventListener?.("change", enable);
    return () => {
      motionPreference.removeEventListener?.("change", enable);
      clear();
    };
  }, [pathname]);
  return null;
}
