"use client";

import { useState } from "react";

const sampleCost = 900;
const currency = new Intl.NumberFormat("en-GH", { maximumFractionDigits: 0 });
const cedis = (value: number) => `GHS ${currency.format(value)}`;

/** Public, illustrative demo only. Not used by the studio costing engine. */
export function ExampleQuote() {
  const [profit, setProfit] = useState(200);
  return (
    <div className="mt-6 border-t border-[#DCC5BE] pt-4" aria-describedby="example-quote-note">
      <label htmlFor="example-quote-profit" className="flex flex-wrap items-baseline justify-between gap-x-4 text-sm font-semibold text-[#512331]">
        Target profit <span className="tabular-nums">{cedis(profit)}</span>
      </label>
      <input id="example-quote-profit" type="range" min={0} max={500} step={25} value={profit}
        aria-valuetext={cedis(profit)} aria-describedby="example-quote-note"
        onChange={(event) => setProfit(event.currentTarget.valueAsNumber)}
        className="h-11 w-full cursor-pointer accent-[#800020] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#800020]" />
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 text-sm text-[#5b3e46]">
        <span>Quote for this example</span>
        <output htmlFor="example-quote-profit" className="text-xl font-semibold tabular-nums text-[#800020]">{cedis(sampleCost + profit)}</output>
      </div>
      <p id="example-quote-note" className="mt-2 text-xs text-[#5b3e46]">Sample only: {cedis(sampleCost)} in costs plus your target profit.</p>
    </div>
  );
}
