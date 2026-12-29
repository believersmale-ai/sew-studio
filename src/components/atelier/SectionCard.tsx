"use client";

import { cn } from "@/lib/utils";
import { ChevronDown } from "lucide-react";

/**
 * Standard section card with a clear title and optional action.
 * Supports optional action slot, padding override, and an accent variant.
 */
export function SectionCard({
  title,
  description,
  action,
  className,
  bodyClassName,
  children,
  accent,
  collapsible = false,
}: {
  title?: string;
  description?: string;
  action?: React.ReactNode;
  className?: string;
  bodyClassName?: string;
  children: React.ReactNode;
  accent?: boolean;
  /** Start closed; retain child state when the user closes the panel. */
  collapsible?: boolean;
}) {
  if (collapsible && title) {
    return (
      <details
        className={cn(
          "clean-section group/section-card min-w-0 border-b border-[#E4DEDD] bg-white",
          
          className
        )}
      >
        <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-3 px-0 py-2.5 text-base font-semibold text-[#30272A] hover:bg-[#FCF8F9] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#800020] [&::-webkit-details-marker]:hidden">
          <span className="min-w-0 break-words">{title}</span>
          <ChevronDown aria-hidden="true" className="size-4 shrink-0 text-[#800020] group-open/section-card:rotate-180 motion-safe:transition-transform" />
        </summary>
        <div className={cn("min-w-0 border-t border-[#E4DEDD] py-3", bodyClassName)}>
          {(description || action) && (
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              {description && <p className="min-w-0 flex-1 basis-40 break-words text-xs leading-4 text-stone-500">{description}</p>}
              {action}
            </div>
          )}
          {children}
        </div>
      </details>
    );
  }

  return (
    <div
      className={cn(
        "clean-section min-w-0 bg-white",
        
        className
      )}
    >
      {(title || action || description) && (
        <div className="clean-section-heading flex flex-wrap items-center justify-between gap-2 min-h-11 py-2">
          <div className="min-w-0 flex-1 basis-40 break-words">
            {title && <h3 className="text-base font-semibold text-[#30272A]">{title}</h3>}
            {description && <p className="mt-0.5 text-xs leading-4 text-stone-500">{description}</p>}
          </div>
          {action}
        </div>
      )}
      <div className={cn("min-w-0 py-2", bodyClassName)}>{children}</div>
    </div>
  );
}
