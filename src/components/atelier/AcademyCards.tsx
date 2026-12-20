import Image from "next/image";
import Link from "next/link";
import { ArrowRight, BookOpen } from "lucide-react";
import type { ReactNode } from "react";

type CoverKind = "course" | "programme" | "template";

function coverFor(kind: CoverKind, topic: string) {
  if (/business|grow|marketing|leadership|management/i.test(topic)) return "/site/maker.webp";
  if (/measurement|pattern|sewing|garment|fitting|fashion|textile/i.test(topic)) return "/site/seamstress.webp";
  return kind === "programme" ? "/site/seamstress.webp" : "/site/thread.webp";
}

export function AcademyCover({ kind, topic, compact = false }: { kind: CoverKind; topic: string; compact?: boolean }) {
  return <div aria-hidden="true" className={`relative isolate overflow-hidden bg-[#580F2B] ${compact ? "h-32 rounded-lg sm:h-36" : "aspect-[16/7]"}`}>
    <Image alt="" src={coverFor(kind, topic)} fill unoptimized sizes="(min-width: 1024px) 30vw, (min-width: 640px) 48vw, 100vw" className="object-cover"/>
    <div className="absolute inset-0 bg-gradient-to-t from-[#340b20]/85 via-[#340b20]/25 to-transparent"/>
    <BookOpen className="absolute bottom-3 left-3 size-7 rounded-md bg-[#351525] p-1.5 text-[#f8dfa9]" aria-hidden="true"/>
  </div>;
}

export function AcademyCardGrid({ children }: { children: ReactNode }) {
  return <div data-academy-card-grid className="@container">
    <ul className="m-0 grid min-w-0 list-none grid-cols-1 gap-4 p-0 @min-[540px]:grid-cols-2 @min-[860px]:grid-cols-3">{children}</ul>
  </div>;
}

type CardProps = {
  kind: CoverKind;
  title: string;
  category?: string | null;
  description?: string | null;
  meta: Array<string | null | undefined>;
  action: string;
} & ({ href: string; onClick?: never } | { href?: never; onClick: () => void });

export function AcademyCard({ kind, title, category, description, meta, action, href, onClick }: CardProps) {
  const actionClass = "inline-flex min-h-11 items-center gap-2 self-start rounded-md border border-[#800020] px-3 py-2 text-sm font-semibold text-[#800020] hover:bg-[#FAF0F2] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#800020]";
  const label = `${action}: ${title}`;
  const actionText = <>{action} <ArrowRight aria-hidden="true" className="size-4 shrink-0"/></>;
  const details = meta.filter(Boolean).join(" · ");
  return <li data-academy-card className="min-w-0">
    <article className="flex h-full min-w-0 flex-col overflow-hidden rounded-xl border border-[#E6D4D8] bg-white">
      <AcademyCover kind={kind} topic={category || title}/>
      <div className="flex flex-1 flex-col gap-2 p-4">
        <p className="break-words text-xs font-semibold text-[#760630]">{category || (kind === "course" ? "Online course" : kind === "template" ? "Suggested template" : "Programme outline")}</p>
        <h3 className="break-words text-base font-semibold text-[#301522]">{title}</h3>
        {description && <p className="break-words whitespace-pre-wrap text-sm leading-relaxed text-stone-700">{description}</p>}
        {details && <p className="break-words text-xs text-stone-700">{details}</p>}
        <div className="mt-auto pt-1">
          {href ? <Link href={href} aria-label={label} className={actionClass}>{actionText}</Link>
            : <button type="button" onClick={onClick} aria-label={label} className={actionClass}>{actionText}</button>}
        </div>
      </div>
    </article>
  </li>;
}
