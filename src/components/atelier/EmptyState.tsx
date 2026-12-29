"use client";

import { cn } from "@/lib/utils";

/**
 * Clear empty state — icon, title, explanation, optional next action.
 */
export function EmptyState({
  icon: Icon,
  title,
  description,
  action,
  className,
}: {
  icon?: React.ComponentType<{ className?: string }>;
  title: string;
  description?: string;
  action?: React.ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "clean-empty flex flex-col items-start border-y border-[#E4DEDD] py-5 text-left",
        className
      )}
    >
      <p className="text-sm font-semibold text-[#3B0010] leading-snug">{title}</p>
      {description && (
        <p className="text-sm leading-relaxed text-stone-600 mt-1.5 max-w-lg">{description}</p>
      )}
      {action && <div className="mt-3">{action}</div>}
    </div>
  );
}

/**
 * Skeleton card — bg-stone-200 placeholder while data loads.
 */
export function SkeletonCard({ className }: { className?: string }) {
  return (
    <div
      className={cn(
        "border-b border-[#E4DEDD] py-3 space-y-2",
        className
      )}
    >
      <div className="h-3 w-20 bg-stone-200 rounded" />
      <div className="h-8 w-32 max-w-full bg-stone-200 rounded" />
      <div className="h-2 w-24 max-w-full bg-stone-200 rounded" />
    </div>
  );
}

export function SkeletonRow({ className }: { className?: string }) {
  return (
    <div className={cn("flex min-w-0 items-center gap-3 py-3", className)}>
      <div className="min-w-0 flex-1 space-y-2">
        <div className="h-3 w-40 max-w-full bg-stone-200 rounded" />
        <div className="h-2 w-24 bg-stone-200 rounded" />
      </div>
      <div className="h-5 w-16 bg-stone-200 rounded" />
    </div>
  );
}

export function SkeletonList({ rows = 4 }: { rows?: number }) {
  return (
    <div role="status" aria-label="Loading records" className="divide-y divide-[#EEDFE3]/60">
      {Array.from({ length: rows }).map((_, i) => (
        <SkeletonRow key={i} />
      ))}
    </div>
  );
}
