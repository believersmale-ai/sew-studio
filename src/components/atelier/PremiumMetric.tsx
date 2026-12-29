"use client";

import { cn } from "@/lib/utils";

type Tone = "violet" | "green" | "amber" | "blue";

/**
 * Metric card: icon tile, label, a large tabular value, optional trend and context.
 * Pass `tone` for the tinted dashboard style; without it the card is plain white
 * (`accent` gives the plain card a violet icon and value).
 */
export function PremiumMetric({
  label,
  value,
  sub,
  accent,
  tone,
  trend,
  trendLabel,
  spark,
  icon: Icon,
  className,
}: {
  label: string;
  value: React.ReactNode;
  sub?: string;
  accent?: boolean;
  tone?: Tone;
  trend?: "up" | "down" | "flat";
  trendLabel?: string;
  spark?: number[];
  icon?: React.ComponentType<{ className?: string }>;
  className?: string;
}) {
  return (
    <div className={cn("clean-metric min-w-0 flex items-baseline justify-between gap-2 border-b border-[#E4DEDD] py-2.5 text-sm",className)}>
      <span className="min-w-0 break-words text-stone-600">{label}{sub&&<span className="block text-xs">{sub}</span>}</span>
      <span className="min-w-0 break-words text-right font-semibold tabular-nums text-[#30272A]">{value}{trend && trend!=="flat" && trendLabel && !/no .*comparison/i.test(trendLabel) && <span className="block text-xs font-normal text-stone-600">{trendLabel}</span>}</span>
    </div>
  );
}

export function Sparkline({
  data,
  accent,
  className,
}: {
  data: number[];
  accent?: boolean;
  className?: string;
}) {
  if (data.length < 2 || !data.every(Number.isFinite) || data.every(v=>v===data[0])) return null;
  const w = 120;
  const h = 28;
  const max = Math.max(...data);
  const min = Math.min(...data);
  const range = max - min || 1;
  const pts = data
    .map((v, i) => {
      const x = (i / (data.length - 1)) * w;
      const y = h - ((v - min) / range) * h;
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(" ");
  const color = accent ? "#800020" : "#776267";
  return (
    <svg aria-hidden="true" viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" className={cn("relative mt-2 h-6 w-full", className)}>
      <polyline points={pts} fill="none" stroke={color} strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" opacity="0.75" />
      <polyline points={`0,${h} ${pts} ${w},${h}`} fill={color} opacity="0.07" />
    </svg>
  );
}
