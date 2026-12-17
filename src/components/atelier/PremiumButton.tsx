"use client";

import { forwardRef } from "react";
import { cn } from "@/lib/utils";
import { Loader2 } from "lucide-react";

type Variant = "primary" | "secondary" | "ghost" | "outline" | "danger";
type Size = "sm" | "md" | "lg" | "icon";

const VARIANTS: Record<Variant, string> = {
  primary:
    "text-white bg-[#800020] hover:bg-[#650019] active:bg-[#561625]",
  secondary:
    "border border-[#800020] bg-white text-[#800020] hover:bg-[#FAF5F6]",
  ghost:
    "bg-transparent text-stone-600 hover:bg-[#F7EFF1] hover:text-[#2F151B]",
  outline:
    "bg-white border border-[#800020] text-[#800020] hover:border-[#650019] hover:bg-[#FCF8F9] active:bg-[#F5EBED]",
  danger:
    "bg-[#B42318] text-white hover:bg-[#912018]",
};

const SIZES: Record<Size, string> = {
  sm: "min-h-11 px-3 text-xs gap-1.5",
  md: "min-h-11 px-4 text-sm gap-2",
  lg: "min-h-11 px-5 text-sm gap-2",
  icon: "h-11 w-11",
};

interface PremiumButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant;
  size?: Size;
  loading?: boolean;
}

export const PremiumButton = forwardRef<
  HTMLButtonElement,
  PremiumButtonProps
>(function PremiumButton(
  {
    children,
    className,
    variant = "primary",
    size = "md",
    loading = false,
    disabled,
    ...props
  },
  ref
) {
  return (
    <button
      ref={ref}
      disabled={disabled || loading}
      className={cn(
        "inline-flex items-center justify-center font-medium rounded-lg transition-colors duration-150 ease-out focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#650019]/35 focus-visible:ring-offset-2 focus-visible:ring-offset-background disabled:opacity-50 disabled:pointer-events-none whitespace-normal break-words max-w-full select-none",
        VARIANTS[variant],
        SIZES[size],
        className
      )}
      {...props}
      data-clean-button={variant}
      aria-busy={loading || undefined}
    >
      {loading && <Loader2 aria-hidden="true" className="w-4 h-4 animate-spin motion-reduce:animate-none" />}
      {children}
    </button>
  );
});
