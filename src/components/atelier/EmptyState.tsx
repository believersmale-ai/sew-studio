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
        "flex flex-col items-center justify-center text-center py-6 sm:py-8 px-4",
        className
      )}
    >
      {Icon && (
        <div className="mb-3" aria-hidden="true">
          <div className="w-11 h-11 rounded-lg bg-[#FCF8F9] border border-[#EEDFE3] flex items-center justify-center">
            <Icon className="w-5 h-5 text-[#800020]" />
          </div>
        </div>
      )}
      <p className="text-base font-semibold text-[#3B0010] leading-snug">{title}</p>
      {description && (
        <p className="text-sm leading-relaxed text-slate-600 mt-1.5 max-w-sm">{description}</p>
      )}
      {action && <div className="mt-3 max-w-full">{action}</div>}
    </div>
  );
}

/**
 * Skeleton card — shimmer placeholder while data loads.
 */
export function SkeletonCard({ className }: { className?: string }) {
  return (
    <div
      role="status"
      aria-label="Loading"
      className={cn(
        "border border-[#EEDFE3] rounded-lg p-4 space-y-3 min-w-0",
        className
      )}
    >
      <div className="h-3 w-20 shimmer motion-reduce:animate-none rounded" />
      <div className="h-8 w-32 shimmer motion-reduce:animate-none rounded" />
      <div className="h-2 w-24 max-w-full shimmer motion-reduce:animate-none rounded" />
    </div>
  );
}

export function SkeletonRow({ className }: { className?: string }) {
  return (
    <div aria-hidden="true" className={cn("flex items-center gap-3 py-3 min-w-0", className)}>
      <div className="w-10 h-10 rounded-full shimmer motion-reduce:animate-none" />
      <div className="flex-1 min-w-0 space-y-2">
        <div className="h-3 w-40 max-w-full shimmer motion-reduce:animate-none rounded" />
        <div className="h-2 w-24 shimmer motion-reduce:animate-none rounded" />
      </div>
      <div className="h-5 w-16 shimmer motion-reduce:animate-none rounded" />
    </div>
  );
}

export function SkeletonList({ rows = 4 }: { rows?: number }) {
  return (
    <div role="status" aria-label="Loading" className="divide-y divide-[#EEDFE3]/60">
      {Array.from({ length: rows }).map((_, i) => (
        <SkeletonRow key={i} />
      ))}
    </div>
  );
}
