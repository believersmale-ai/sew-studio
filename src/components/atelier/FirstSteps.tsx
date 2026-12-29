"use client";

import { useId, useState } from "react";
import { Check, ChevronRight, UserPlus, ShoppingBag, Wallet, ArrowRightCircle } from "lucide-react";
import { cn } from "@/lib/utils";
import type { ViewKey } from "@/stores/nav";

type Go = (view: ViewKey, opts?: { id?: string | null; params?: Record<string, string> }) => void;

/**
 * The four things a new studio does first: add a customer, add an order,
 * record a payment, move the order along. Everything else in the app stays
 * available but out of the way until these are done.
 */
export function FirstSteps({
  customersCount,
  ordersCount,
  hasPayment,
  hasMovedOrder,
  firstOrderId,
  go,
  className,
}: {
  customersCount: number;
  ordersCount: number;
  hasPayment: boolean;
  hasMovedOrder: boolean;
  firstOrderId?: string | null;
  go: Go;
  className?: string;
}) {
  const [expanded, setExpanded] = useState(false);
  const listId = useId();
  const steps = [
    {
      title: "Add a customer",

      icon: UserPlus,
      done: customersCount > 0,
      cta: "Add customer",
      run: () => go("customers", { params: { add: "1" } }),
    },
    {
      title: "Add an order",

      icon: ShoppingBag,
      done: ordersCount > 0,
      cta: "Add order",
      run: () => go("new-order"),
    },
    {
      title: "Record a payment",

      icon: Wallet,
      done: hasPayment,
      cta: "Open order",
      run: () => (firstOrderId ? go("order", { id: firstOrderId }) : go("orders")),
    },
    {
      title: "Update order status",

      icon: ArrowRightCircle,
      done: hasMovedOrder,
      cta: "Open board",
      run: () => go("board"),
    },
  ];
  const current = steps.findIndex((s) => !s.done);
  const doneCount = steps.filter((s) => s.done).length;

  return (
    <section
      aria-label="First steps"
      className={cn("rounded-xl border border-[#E6D4D8] bg-white p-3 shadow-xs sm:p-4", className)}
    >
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <div>
          <h2 className="font-sans text-xl font-semibold text-[#3B0010]">Studio setup</h2>
        </div>
        <div className="flex items-center gap-3"><p className="text-xs tabular-nums text-stone-500">{doneCount} of 4 done</p><button type="button" data-studio-disclosure-trigger aria-expanded={expanded} aria-controls={listId} onClick={() => setExpanded(v => !v)} className="min-h-11 rounded-md px-2 text-sm font-semibold text-[#800020] focus-visible:ring-2 focus-visible:ring-[#800020]">{expanded ? "Hide" : "Show"}</button></div>
      </div>

      <ol id={listId} data-studio-disclosure-content hidden={!expanded} className={cn("mt-3 gap-2", expanded && "grid")}>
        {steps.map((s, i) => {
          const Icon = s.icon;
          const isCurrent = i === current;
          return (
            <li
              key={s.title}
              className={cn(
                "flex items-center gap-3 rounded-lg border px-3 py-2 transition-colors",
                s.done
                  ? "border-emerald-200 bg-emerald-50/50"
                  : isCurrent
                  ? "border-[#800020]/40 bg-[#FAF0F2]"
                  : "border-[#EEDFE3] bg-white"
              )}
            >
              <span
                className={cn(
                  "flex size-8 shrink-0 items-center justify-center rounded-full text-xs font-semibold",
                  s.done ? "bg-emerald-100 text-emerald-700" : isCurrent ? "bg-[#800020] text-white" : "bg-stone-100 text-stone-500"
                )}
              >
                {s.done ? <Check className="size-4" /> : <Icon className="size-4" />}
              </span>
              <span className="min-w-0 flex-1">
                <span className={cn("block text-sm font-medium", s.done ? "text-stone-500 line-through decoration-stone-300" : "text-[#3B0010]")}>
                  {s.title}
                </span>

              </span>
              {!s.done && (
                <button
                  type="button"
                  onClick={s.run}
                  className={cn(
                    "inline-flex shrink-0 items-center gap-1 rounded-md min-h-11 px-3 py-1.5 text-xs font-semibold transition-colors",
                    isCurrent ? "bg-[#800020] text-white hover:bg-[#650019]" : "border border-[#E6D4D8] text-[#3B0010] hover:bg-[#FCF8F9]"
                  )}
                >
                  {s.cta}
                  <ChevronRight className="size-3.5" />
                </button>
              )}
            </li>
          );
        })}
      </ol>
    </section>
  );
}
