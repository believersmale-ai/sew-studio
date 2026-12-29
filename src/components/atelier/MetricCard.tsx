"use client";

import { cn } from "@/lib/utils";

export function MetricCard({
  label,
  value,
  sub,
  accent,
  className,
}: {
  label: string;
  value: string | number;
  sub?: string;
  accent?: boolean;
  className?: string;
}) {
  return <div className={cn("clean-metric flex min-h-11 min-w-0 items-baseline justify-between gap-3 border-b border-[#E4DEDD] py-3 text-sm",className)}>
    <span className="min-w-0 break-words text-stone-600">{label}{sub&&<span className="block text-xs">{sub}</span>}</span>
    <span className={cn("min-w-0 break-words text-right font-semibold tabular-nums",accent?"text-[#800020]":"text-[#30272A]")}>{value}</span>
  </div>;
}
