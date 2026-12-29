"use client";

import type { ButtonHTMLAttributes, ReactNode } from "react";
import { forwardRef } from "react";
import { BrandLogo } from "@/components/atelier/BrandMark";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";

/** One responsive page heading. Sidebar and account controls can vary by viewport. */
export function WorkspaceHeader({ title, brand = "Sewsiness", showDesktopLogo = false, overview = false, mobileLeading, leading, actions }: { title: string; brand?: string; showDesktopLogo?: boolean; overview?: boolean; mobileLeading?: ReactNode; leading?: ReactNode; actions?: ReactNode }) {
  return <header data-topbar data-workspace-header className="sticky top-0 z-30 shrink-0 bg-[#800020] pt-safe text-white md:pt-0">
    <div data-workspace-masthead className="flex min-h-[4.75rem] min-w-0 items-center gap-2.5 px-3.5 py-2 sm:gap-3 sm:px-5 md:min-h-16 md:px-4 xl:px-8">
      {mobileLeading && <div data-workspace-menu-leading className="shrink-0 lg:hidden">{mobileLeading}</div>}
      <span data-workspace-wordmark className={cn("grid shrink-0 place-items-center rounded-lg bg-white px-1.5 py-1 ring-1 ring-inset ring-[#EADDD9]", !showDesktopLogo && "lg:hidden")}>
        <BrandLogo width={98} />
      </span>
      {leading && <div className="hidden shrink-0 lg:block">{leading}</div>}
      <div data-workspace-title data-home-overview={overview ? "" : undefined} className="min-w-0 flex-1">
        {!overview && (brand === "Sewsiness" ? (!showDesktopLogo && <p className="hidden text-xs text-white/90 md:block">{brand}</p>) : (
          <p className="truncate text-xs text-white/90" title={brand}>{brand}</p>
        ))}
        <h1 className="break-words font-semibold leading-tight text-white md:truncate">{title}</h1>
        {overview && <p data-overview-studio className="truncate text-[11px] leading-tight" title={brand}>{brand}</p>}
      </div>
      {actions && <div className="flex shrink-0 items-center gap-2 md:gap-3">{actions}</div>}
    </div>
  </header>;
}

export function CleanScreen({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cn("clean-screen mx-auto w-full min-w-0 max-w-[780px] space-y-6 bg-white px-5 pb-8 pt-5 font-sans text-[#30272A] sm:px-8", className)}>{children}</div>;
}
export function CleanSection({ title, action, children, className }: { title: string; action?: ReactNode; children: ReactNode; className?: string }) {
  return <section className={cn("min-w-0", className)}><div className="mb-2 flex min-w-0 flex-wrap items-center justify-between gap-2"><h2 className="text-base font-semibold leading-snug">{title}</h2>{action}</div>{children}</section>;
}
export function CleanValueRow({ label, value }: { label: ReactNode; value: ReactNode }) {
  return <div className="flex min-h-[52px] min-w-0 items-center justify-between gap-3 border-b border-[#E4DEDD] py-3 text-sm sm:text-base"><span className="min-w-0 break-words">{label}</span><span className="shrink-0 text-right font-semibold tabular-nums">{value}</span></div>;
}
export function CleanListRow({ title, subtitle, trailing, onClick }: { title: ReactNode; subtitle?: ReactNode; trailing?: ReactNode; onClick?: () => void }) {
  const contents = <><span className="min-w-0 flex-1"><span className="block break-words font-semibold">{title}</span>{subtitle && <span className="block break-words text-sm text-stone-600">{subtitle}</span>}</span>{trailing && <span className="shrink-0 text-sm text-stone-700">{trailing}</span>}</>;
  const style = "flex min-h-14 w-full min-w-0 items-center gap-3 border-b border-[#E4DEDD] py-3 text-left text-sm";
  return onClick ? <button type="button" className={cn(style,"hover:bg-[#FAF7F8]")} onClick={onClick}>{contents}</button> : <div className={style}>{contents}</div>;
}
type CleanButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & { variant?: "primary" | "outline" | "link" };
export const CleanButton = forwardRef<HTMLButtonElement, CleanButtonProps>(function CleanButton({ variant="primary", className, children, type="button", ...props }, ref) {
  return <button ref={ref} type={type} data-clean-button={variant} className={cn("inline-flex min-h-11 min-w-0 max-w-full items-center justify-center rounded-lg px-3 py-2 text-center text-sm font-semibold leading-tight transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#800020] disabled:cursor-not-allowed disabled:opacity-50", variant==="primary"?"border border-[#800020] bg-[#800020] text-white hover:bg-[#650019]":variant==="outline"?"border border-[#800020] bg-white text-[#800020] hover:bg-[#FAF5F6]":"text-[#800020] underline underline-offset-2", className)} {...props}>{children}</button>;
});
export function CleanEmpty({ title, description, action }: { title: string; description: string; action?: ReactNode }) {
  return <div className="space-y-2 border-y border-[#E4DEDD] py-5 text-sm"><p className="font-semibold">{title}</p><p className="text-stone-600">{description}</p>{action}</div>;
}
export function CleanLoading({ label="Loading…" }: { label?: string }) {
  return <div role="status" className="space-y-3 py-4"><p className="text-sm text-stone-600">{label}</p>{[1,2,3].map(i=><div key={i} aria-hidden="true" className="h-11 border-b border-[#E4DEDD]"><div className="h-3 w-2/3 rounded bg-stone-200 motion-safe:animate-pulse"/></div>)}</div>;
}
export function CleanError({ title="Could not load this information", retry }: { title?: string; retry: () => void }) {
  return <div data-studio-feedback="" role="alert" className="space-y-2 border-y border-[#E4DEDD] py-5 text-sm"><p className="font-semibold">{title}</p><p className="text-stone-600">Check your connection and try again.</p><CleanButton variant="outline" onClick={retry}>Retry</CleanButton></div>;
}
export function CleanDialog({ open, onOpenChange, title, description, children }: { open: boolean; onOpenChange: (open:boolean)=>void; title:string; description:string; children:ReactNode }) {
  return <Dialog open={open} onOpenChange={onOpenChange}><DialogContent className="clean-dialog w-[calc(100vw-24px)] max-h-[90dvh] max-w-md overflow-y-auto rounded-xl bg-white p-5 font-sans"><DialogHeader><DialogTitle className="text-lg font-semibold">{title}</DialogTitle><DialogDescription>{description}</DialogDescription></DialogHeader>{children}</DialogContent></Dialog>;
}
export function CleanField({ label, htmlFor, children }: { label:string; htmlFor:string; children:ReactNode }) {
  return <div className="space-y-1.5"><label htmlFor={htmlFor} className="block text-sm font-medium">{label}</label>{children}</div>;
}
