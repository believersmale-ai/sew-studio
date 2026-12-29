"use client";

import { cn } from "@/lib/utils";

/**
 * The AppShell top bar is the single source of page title, studio context,
 * and account identity. Individual views provide contextual guidance and actions.
 * Retain the existing props so all views continue to compile unchanged.
 */
export function PageHeader({
  actions,
  className,
}: {
  eyebrow?: string;
  eyebrowIcon?: React.ComponentType<{ className?: string }>;
  title: string;
  subtitle?: string;
  actions?: React.ReactNode;
  className?: string;
}) {
  if (!actions) return null;
  return (
    <div className={cn("flex w-full min-w-0 flex-wrap items-center justify-end gap-2 mb-2", className)}>
      {actions && <div className="ml-auto flex min-w-0 max-w-full flex-wrap items-center gap-2 max-sm:w-full max-sm:[&>button]:flex-1 max-sm:[&>a]:flex-1 [&>button]:max-w-full [&>a]:max-w-full [&>button]:whitespace-normal [&>a]:whitespace-normal max-sm:[&>button]:min-h-11 max-sm:[&>a]:min-h-11">{actions}</div>}
    </div>
  );
}
