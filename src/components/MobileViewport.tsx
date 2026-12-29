"use client";
import { useEffect } from "react";

export function MobileViewport() {
  useEffect(() => {
    const viewport = window.visualViewport;
    if (!viewport) return;
    const root = document.documentElement;
    const coarse = window.matchMedia("(pointer: coarse)");
    let frame: number | null = null;
    let lastHeight = "";
    let lastInset = "";
    const update = () => {
      frame = null;
      const mobile = coarse.matches && Math.abs(viewport.scale - 1) < 0.05;
      const height = mobile ? viewport.height + "px" : "100dvh";
      const inset = (mobile ? Math.max(0, window.innerHeight - viewport.height - viewport.offsetTop) : 0) + "px";
      if (height !== lastHeight) {
        root.style.setProperty("--mobile-visible-height", height);
        lastHeight = height;
      }
      if (inset !== lastInset) {
        root.style.setProperty("--mobile-keyboard-inset", inset);
        lastInset = inset;
      }
    };
    const schedule = () => {
      if (frame === null) frame = requestAnimationFrame(update);
    };
    update();
    viewport.addEventListener("resize", schedule);
    viewport.addEventListener("scroll", schedule);
    window.addEventListener("resize", schedule);
    coarse.addEventListener("change", schedule);
    return () => {
      if (frame !== null) cancelAnimationFrame(frame);
      viewport.removeEventListener("resize", schedule);
      viewport.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", schedule);
      coarse.removeEventListener("change", schedule);
      root.style.removeProperty("--mobile-visible-height");
      root.style.removeProperty("--mobile-keyboard-inset");
    };
  }, []);
  return null;
}
