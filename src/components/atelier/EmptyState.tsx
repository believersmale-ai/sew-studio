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
        "flex flex-col items-center justify-center text-center py-6 px-4",
        className
      )}
    >
      {Icon && (
        <div className="mb-2" aria-hidden="true">
          <div className="w-9 h-9 rounded-md bg-stone-100 flex items-center justify-center">
            <Icon className="w-5 h-5 text-slate-600" />
          </div>
        </div>
      )}
      <p className="text-sm font-semibold text-[#3B0010] leading-snug">{title}</p>
      {description && (
        <p className="text-sm leading-relaxed text-slate-600 mt-1.5 max-w-sm">{description}</p>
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
        "border border-[#EEDFE3] rounded-lg p-3 space-y-2",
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
      <div className="w-10 h-10 rounded-full bg-stone-200" />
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
