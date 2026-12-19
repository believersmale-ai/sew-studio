"use client";

import { useState } from "react";

export function AtelierStory({ studioImage, studioImageAlt }: { studioImage: string; studioImageAlt: string }) {
  const [chapter, setChapter] = useState(0);
  const frames = [
    { label: "Handwork", caption: "Hand-finishing an embroidered bodice.", src: "/site/hero.webp", portrait: "/site/maker.webp", alt: "A dressmaker stitching gold embroidery onto a burgundy garment" },
    { label: "Materials", caption: "Cloth, thread and the tools of the trade.", src: "/site/thread.webp", portrait: "/site/thread.webp", alt: "Stacked fabric, burgundy and gold thread, and tailoring scissors" },
    { label: "In the studio", caption: "From the first fitting to the last stitch.", src: studioImage, portrait: studioImage, alt: studioImageAlt },
  ];
  const frame = frames[chapter];

  return (
    <figure className="m-0">
      <picture id="atelier-image" className="block aspect-[4/3] overflow-hidden bg-[#35121D] sm:aspect-[2/1] lg:aspect-[2.38/1]">
        <source media="(max-width: 639px)" srcSet={frame.portrait} />
        <img src={frame.src} alt={frame.alt} fetchPriority={chapter === 0 ? "high" : "auto"}
          className="block size-full object-cover object-[52%_46%]" />
      </picture>
      <figcaption className="border-b border-[#CDBDB0] lg:flex lg:items-center lg:justify-between lg:gap-8">
        <div aria-live="polite" className="border-b border-[#E9DFD5] py-2.5 text-sm italic text-[#604652] lg:border-b-0" id="atelier-caption">{frame.caption}</div>
        <div role="group" aria-label="Atelier photo chapters" className="grid grid-cols-3 lg:flex lg:gap-7">
          {frames.map(({ label }, i) => (
            <button key={label} type="button" aria-pressed={chapter === i} aria-controls="atelier-image atelier-caption"
              onClick={() => setChapter(i)}
              className="min-h-11 border-b-2 border-transparent px-1 text-left text-xs font-semibold text-[#604652] underline-offset-4 hover:underline aria-pressed:border-[#800020] aria-pressed:text-[#800020] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#800020] sm:text-sm">
              <span className="mr-1 font-normal tabular-nums text-[#79524F] sm:mr-2" aria-hidden="true">0{i + 1}</span>{label}
            </button>
          ))}
        </div>
      </figcaption>
    </figure>
  );
}
