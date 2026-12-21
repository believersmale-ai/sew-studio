"use client";

import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { apiGet } from "@/lib/api";
import { SectionCard } from "@/components/atelier/SectionCard";

type Row = {
  staff_id: string | null;
  staff_name: string;
  inspected_orders: number;
  passed_orders: number;
  rework_orders: number;
  inspections: number;
  passed_inspections: number;
  repeat_inspections: number;
};

const METRICS = [
  ["inspected_orders", "Orders inspected"],
  ["passed_orders", "Latest passed"],
  ["rework_orders", "Latest rework"],
  ["inspections", "Inspections"],
  ["repeat_inspections", "Repeat inspections"],
] as const;

export function QualityReport() {
  const [month, setMonth] = useState(new Date().toISOString().slice(0, 7));
  const report = useQuery({
    queryKey: ["quality-report", month],
    queryFn: () => apiGet<Row[]>("/api/quality-report?month=" + month),
    staleTime: 0,
  });
  const rows = report.data || [];
  const sum = (key: (typeof METRICS)[number][0] | "passed_inspections") =>
    rows.reduce((total, row) => total + row[key], 0);
  const inspections = sum("inspections");
  const passRate = inspections ? Math.round(100 * sum("passed_inspections") / inspections) + "%" : "—";
  const totals = [
    ["Orders inspected", sum("inspected_orders")],
    ["Inspection pass rate", passRate],
    ["Latest result: rework", sum("rework_orders")],
    ["Repeat inspections", sum("repeat_inspections")],
  ] as const;

  return (
    <SectionCard
      title="Production quality report"
      description="Monthly inspection activity (UTC)."
      action={
        <label className="block min-w-0 text-xs font-medium text-stone-700">
          Reporting month
          <input
            type="month"
            className="mt-1 block min-h-11 max-w-full rounded-lg border bg-white px-2 text-sm"
            value={month}
            onChange={(event) => { if (event.target.value) setMonth(event.target.value); }}
          />
        </label>
      }
    >
      {report.isLoading ? <p role="status" className="text-sm text-stone-600">Loading quality report…</p> :
        report.isError ? (
          <p role="alert" className="text-sm">Unable to load report.{" "}
            <button type="button" onClick={() => void report.refetch()} className="min-h-11 px-2 text-[#800020] underline">
              Retry
            </button>
          </p>
        ) : (
          <>
            <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-lg border border-[#E8DDE0] bg-[#E8DDE0] @min-[660px]:grid-cols-[repeat(4,minmax(0,1fr))]">
              {totals.map(([label, value]) => (
                <div key={label} className="min-w-0 bg-[#FCF8F9] px-3 py-2">
                  <dt className="text-xs text-stone-700">{label}</dt>
                  <dd className="text-lg font-semibold tabular-nums text-[#800020]">{value}</dd>
                </div>
              ))}
            </dl>
            {rows.length === 0 ? (
              <p className="my-3 text-sm text-stone-600">No inspections recorded this month. Choose another month to review earlier results.</p>
            ) : (
              <>
                <ul aria-label="Quality by current assignee" className="mt-3 space-y-2 @min-[720px]:hidden">
                  {rows.map((row) => (
                    <li key={row.staff_id ?? "unassigned"} className="min-w-0 rounded-lg border border-[#E8DDE0] px-3 py-2">
                      <h4 className="wrap-anywhere text-sm font-semibold text-[#35121D]">{row.staff_name}</h4>
                      <dl className="mt-1 divide-y divide-[#E8DDE0]">
                        {METRICS.map(([key, label]) => (
                          <div key={key} className="flex items-baseline justify-between gap-3 py-1 text-sm">
                            <dt className="text-stone-600">{label}</dt>
                            <dd className="tabular-nums font-medium">{row[key]}</dd>
                          </div>
                        ))}
                      </dl>
                    </li>
                  ))}
                </ul>
                <div className="mt-3 hidden @min-[720px]:block">
                  <table className="table! w-full min-w-0! table-fixed text-sm">
                    <caption className="sr-only">Quality by current assignee</caption>
                    <thead className="bg-[#FCF8F9] text-stone-700">
                      <tr>
                        <th scope="col" className="w-[25%] px-2 py-2 text-left">Current assignee</th>
                        {METRICS.map(([key, label]) => <th key={key} scope="col" className="px-2 py-2 text-right">{label}</th>)}
                      </tr>
                    </thead>
                    <tbody>
                      {rows.map((row) => (
                        <tr key={row.staff_id ?? "unassigned"} className="border-b border-[#E8DDE0]">
                          <th scope="row" className="wrap-anywhere px-2 py-2 text-left font-medium">{row.staff_name}</th>
                          {METRICS.map(([key]) => <td key={key} className="px-2 py-2 text-right tabular-nums">{row[key]}</td>)}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </>
            )}
          </>
        )}
      <p className="mt-3 max-w-3xl text-xs leading-relaxed text-stone-600">
        The assignee shown is the current order assignee, not necessarily the person responsible for a defect. Latest results use the last inspection in the selected month, not the current release status. Repeats include earlier attempts from previous months. This is not an employee rating.
      </p>
    </SectionCard>
  );
}
