"use client";

import { cn } from "@/lib/utils";

// Portal-specific lightweight presentational components (no studio dependencies).

export function PageHeader({
  eyebrow,
  title,
  subtitle,
}: {
  eyebrow?: string;
  title: string;
  subtitle?: string;
}) {
  return (
    <div className="mb-6 animate-fade-in-up">
      <h1
        className="font-sans font-semibold text-[#2F151B] leading-tight"
        style={{ fontSize: "clamp(22px, 3vw, 28px)" }}
      >
        {title}
      </h1>
      {subtitle && <p className="text-sm text-stone-500 mt-2">{subtitle}</p>}
    </div>
  );
}

export function SectionCard({
  title,
  description,
  children,
  className,
}: {
  title?: string;
  description?: string;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "clean-section bg-white border-b border-[#E4DEDD]",
        className
      )}
    >
      {title && (
        <div className="pt-3 pb-2">
          <h3 className="text-sm font-semibold tracking-tight text-slate-800">
            {title}
          </h3>
          {description && <p className="text-xs text-stone-500 mt-1">{description}</p>}
        </div>
      )}
      <div className="py-3">{children}</div>
    </div>
  );
}
