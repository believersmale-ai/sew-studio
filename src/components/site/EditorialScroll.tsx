"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";

// Native scrolling remains in charge. Only the decorative image inside each
// clipped frame moves; the frame, navigation, reading order and controls stay
// in their original positions. No hidden initial content or wheel interception.
const marketingPages = new Set(["/", "/academy", "/our-story", "/products/studio-systems"]);
const clamp = (value: number) => Math.min(1, Math.max(0, value));

export function EditorialScroll() {
  const pathname = usePathname();
  useEffect(() => {
    const doc = document.documentElement;
    const main = document.getElementById("main");
    if (!main) return;
    const preference = window.matchMedia("(prefers-reduced-motion: reduce)");
    const progress = document.querySelector<HTMLElement>("[data-editorial-progress]");
    let observer: IntersectionObserver | undefined;
    let frame = 0;
    let headings: HTMLElement[] = [];
    let photos: HTMLElement[] = [];
    const update = () => {
      frame = 0;
      const max = Math.max(0, doc.scrollHeight - doc.clientHeight);
      progress?.style.setProperty("--editorial-scroll-progress", String(max ? clamp(window.scrollY / max) : 0));
      const height = window.innerHeight;
      // Read each stable frame (never its transformed image), then write the
      // composite-only transforms. The opposing travel is deliberately visible
      // throughout the viewport passage, including slow touch scrolling.
      const positions = photos.map(photo => {
        const rect = photo.getBoundingClientRect();
        const passage = clamp((height - rect.top) / (height + rect.height));
        const travel = (passage * 2 - 1) * 14;
        return { photo, travel, scale: 1 + Math.abs(travel) * .026 };
      });
      for (const { photo, travel, scale } of positions) {
        photo.style.setProperty("--editorial-photo-shift", `${travel.toFixed(2)}%`);
        photo.style.setProperty("--editorial-photo-scale", scale.toFixed(3));
      }
    };
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(update);
    };
    const clear = () => {
      observer?.disconnect();
      observer = undefined;
      window.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", schedule);
      if (frame) cancelAnimationFrame(frame);
      frame = 0;
      delete doc.dataset.sewEditorialScroll;
      progress?.style.removeProperty("--editorial-scroll-progress");
      for (const heading of headings) delete heading.dataset.editorialEntered;
      for (const photo of photos) {
        photo.style.removeProperty("--editorial-photo-shift");
        photo.style.removeProperty("--editorial-photo-scale");
      }
      headings = [];
      photos = [];
    };
    const enable = () => {
      clear();
      if (preference.matches) return;
      doc.dataset.sewEditorialScroll = "true";
      // Marketing content only. Do not animate order, payment, login or
      // application forms, or course card links and their controls.
      if (marketingPages.has(pathname)) {
        headings = Array.from(main.querySelectorAll<HTMLElement>("section h2, section h3, article > h2"))
          .filter(heading => !heading.closest("a, button, form, [role='dialog']"));
        photos = Array.from(main.querySelectorAll<HTMLElement>("[data-editorial-frame]"));
        if ("IntersectionObserver" in window) {
          observer = new IntersectionObserver(entries => {
            for (const entry of entries) {
              if (entry.isIntersecting) {
                (entry.target as HTMLElement).dataset.editorialEntered = "true";
                observer?.unobserve(entry.target);
              }
            }
          }, { threshold: .15, rootMargin: "0px 0px -18% 0px" });
          for (const heading of headings) observer.observe(heading);
        }
      }
      window.addEventListener("scroll", schedule, { passive: true });
      window.addEventListener("resize", schedule, { passive: true });
      schedule();
    };
    enable();
    preference.addEventListener?.("change", enable);
    return () => {
      preference.removeEventListener?.("change", enable);
      clear();
    };
  }, [pathname]);
  return null;
}
