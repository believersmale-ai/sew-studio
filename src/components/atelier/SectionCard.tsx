"use client";

import { cn } from "@/lib/utils";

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
}: {
  title?: string;
  description?: string;
  action?: React.ReactNode;
  className?: string;
  bodyClassName?: string;
  children: React.ReactNode;
  accent?: boolean;
}) {
  return (
    <div
      className={cn(
        "min-w-0 rounded-lg border border-[#E4DEDD] bg-white",
        accent && "border-l-2 border-l-[#650019]",
        className
      )}
    >
      {(title || action || description) && (
        <div className="flex flex-wrap items-center justify-between gap-2 px-3 sm:px-4 min-h-11 py-2 border-b border-[#E4DEDD]">
          <div className="min-w-0 flex-1 basis-40 break-words">
            {title && <h3 className="text-sm font-semibold text-[#351823]">{title}</h3>}
            {description && <p className="mt-0.5 text-xs leading-4 text-stone-500">{description}</p>}
          </div>
          {action}
        </div>
      )}
      <div className={cn("min-w-0 p-3 sm:p-4", bodyClassName)}>{children}</div>
    </div>
  );
}
