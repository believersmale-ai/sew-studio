import type { ReactNode } from "react";
import { NewYearGreeting } from "@/components/SeasonalTheme";
import Link from "next/link";
import { BookOpen, GraduationCap, ArrowUpRight, LayoutDashboard } from "lucide-react";
import { SkipLink } from "@/components/atelier/clean/SkipLink";
import { BrandMark } from "@/components/atelier/BrandMark";

/** The authenticated learning workspace, separate from the public marketing site. */
export function AcademyLearningShell({ children, studio = false, current = "courses", learner = false }: {
  children: ReactNode;
  studio?: boolean;
  learner?: boolean;
  current?: "courses" | "learning" | "sign-in";
}) {
  const links = [
    { href: "/academy/me", label: "My learning", active: current === "learning", Icon: LayoutDashboard },
    { href: "/academy/learn", label: "My courses", active: current === "courses", Icon: BookOpen },
    { href: "/academy", label: learner ? "Explore Academy" : "Academy website", active: false, Icon: GraduationCap },
    ...(studio ? [{ href: "/app", label: "Back to studio", active: false, Icon: ArrowUpRight }] : []),
  ];

  return (
    <div data-academy-lms className="clean-route min-h-dvh min-w-0 bg-white font-sans text-[#30272A]">
      <SkipLink target="academy-main" />
      <header data-academy-lms-header className="bg-[#800020] text-white">
        <div className="mx-auto flex max-w-[1380px] min-w-0 flex-wrap items-center justify-between gap-x-6 px-4 py-1 sm:px-8">
          <div className="flex min-h-16 min-w-0 items-center gap-3">
            <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-white"><BrandMark size={30}/></span>
            <div className="min-w-0"><span className="block break-words text-lg font-semibold leading-tight">Sewsiness Academy</span><span className="block text-[11px] font-semibold tracking-wide text-[#eed5a9]">FASHION LEARNING</span></div>
          </div>
          <nav aria-label="Learning navigation" className={`grid w-full min-w-0 gap-x-1 sm:flex sm:w-auto sm:flex-wrap ${studio ? "grid-cols-2" : "grid-cols-3"}`}>
            {links.map(link => <Link key={link.href} href={link.href} aria-current={link.active ? "page" : undefined} className={`flex min-h-11 min-w-0 items-center justify-center gap-1.5 border-b-[3px] px-1.5 py-2 text-center text-xs font-semibold leading-tight sm:justify-center sm:text-sm focus-visible:outline focus-visible:outline-2 focus-visible:outline-white sm:flex-none sm:px-4 ${link.active ? "border-[#edd4a3] text-white" : "border-transparent text-white/90 hover:bg-white/10"}`}><link.Icon size={16} className="shrink-0" aria-hidden="true"/>{link.label}</Link>)}
          </nav>
        </div>
      </header>
      <NewYearGreeting variant="workspace" />
      <main id="academy-main" tabIndex={-1} className="min-w-0">{children}</main>
    </div>
  );
}
