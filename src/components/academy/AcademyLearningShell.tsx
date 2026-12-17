import type { ReactNode } from "react";
import Link from "next/link";
import { BrandMark } from "@/components/atelier/BrandMark";

/** The authenticated learning workspace, separate from the public marketing site. */
export function AcademyLearningShell({ children, studio = false, current = "courses", learner = false }: {
  children: ReactNode;
  studio?: boolean;
  learner?: boolean;
  current?: "courses" | "learning" | "sign-in";
}) {
  const links = [
    { href: "/academy/learn", label: "Courses", active: current === "courses" },
    { href: "/academy/me", label: "My learning", active: current === "learning" },
    ...(studio ? [{ href: "/app", label: "Back to studio", active: false }]
      : !learner ? [{ href: "/academy", label: "Academy website", active: false }] : []),
  ];

  return (
    <div data-academy-lms className="clean-route min-h-dvh min-w-0 bg-white font-sans text-[#30272A]">
      <a href="#academy-main" className="sr-only focus:not-sr-only focus:block focus:bg-white focus:p-3 focus:text-[#800020]">Skip to content</a>
      <header data-academy-lms-header className="bg-[#800020] text-white">
        <div className="mx-auto flex max-w-7xl min-w-0 flex-wrap items-center justify-between gap-x-6 px-4 sm:px-8">
          <div className="flex min-h-16 min-w-0 items-center gap-3">
            <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-white"><BrandMark size={30}/></span>
            <span className="break-words text-lg font-semibold">Sewsiness Academy</span>
          </div>
          <nav aria-label="Learning navigation" className="flex w-full min-w-0 flex-wrap sm:w-auto">
            {links.map(link => <Link key={link.href} href={link.href} aria-current={link.active ? "page" : undefined} className={`flex min-h-11 min-w-0 flex-1 items-center justify-center border-b-[3px] px-2 py-2 text-center text-sm font-semibold leading-tight focus-visible:outline focus-visible:outline-2 focus-visible:outline-white sm:flex-none sm:px-4 ${link.active ? "border-white text-white" : "border-transparent text-white/90 hover:bg-white/10"}`}>{link.label}</Link>)}
          </nav>
        </div>
      </header>
      <main id="academy-main" className="min-w-0">{children}</main>
    </div>
  );
}
