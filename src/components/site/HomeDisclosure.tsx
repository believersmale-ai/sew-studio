import type { ReactNode } from "react";
import { ChevronDown } from "lucide-react";
import { heading } from "@/components/site/SiteShell";

/** Preserve full, server-rendered public content once, with native keyboard and
 * no-JavaScript disclosure controls. Existing fragment IDs remain on sections. */
export function HomeDisclosure({ id, title, description, children }: {
  id: string; title: string; description: string; children: ReactNode;
}) {
  return (
    <section id={id} data-home-section className="scroll-mt-32 bg-[#FAF6EF]">
      <details data-home-disclosure className="group">
        <summary className="mx-auto flex min-h-16 w-full max-w-7xl cursor-pointer list-none items-center justify-between gap-3 border-t border-[#E7D8CE] px-3 py-4 text-[#35121D] focus-visible:outline-2 focus-visible:outline-[#800020] sm:px-6 lg:px-8 [&::-webkit-details-marker]:hidden">
          <span className="min-w-0"><span className={`${heading} block break-words text-xl font-semibold leading-tight sm:text-2xl`}>{title}</span>
          <span className="mt-1 block text-xs leading-5 text-[#624650] sm:text-sm">{description}</span></span>
          <ChevronDown aria-hidden="true" className="size-5 shrink-0 text-[#800020] motion-safe:transition-transform group-open:rotate-180" />
        </summary>
        {children}
      </details>
    </section>
  );
}
