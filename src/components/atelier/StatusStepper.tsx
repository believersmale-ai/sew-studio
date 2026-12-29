"use client";

import { cn } from "@/lib/utils";
import { ORDER_STATUSES } from "@/lib/format";

export function StatusStepper({
  current,
  className,
}: {
  current: string;
  className?: string;
}) {
  const idx = ORDER_STATUSES.indexOf(current as (typeof ORDER_STATUSES)[number]);
  return (
    <div className={cn("w-full min-w-0", className)}>
      <div className="grid grid-cols-1 gap-2 @min-[640px]:grid-cols-3 @min-[1000px]:grid-cols-4">
        {ORDER_STATUSES.map((s, i) => {
          const done = i < idx;
          const active = i === idx;
          return (
            <div key={s} className="min-w-0" aria-current={active?"step":undefined}>
              <div className="flex min-h-11 items-center gap-3 rounded-lg border border-stone-200 px-3 py-2">
                <div
                  className={cn(
                    "w-3 h-3 shrink-0 rounded-full border",
                    done && "bg-[#800020] border-[#800020]",
                    active &&
                      "bg-[#B45309] border-[#B45309] ring-4 ring-[#B45309]/15",
                    !done && !active && "bg-white border-stone-300"
                  )}
                />
                <span
                  className={cn(
                    "min-w-0 break-words text-sm leading-tight font-medium",
                    active
                      ? "text-[#B45309]"
                      : done
                        ? "text-[#2F151B]"
                        : "text-stone-400"
                  )}
                >
                  {s}
                </span>
              </div>

            </div>
          );
        })}
      </div>
    </div>
  );
}
