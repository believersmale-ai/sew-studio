"use client";
import {useEffect,useState} from "react";
import {apiGet,apiErrorMessage} from "@/lib/api";
type Row={month:string;currency:string;plan:string;payments:number;amountMinor:string};
function money(minor:string){const n=BigInt(minor);return (n/BigInt(100)).toLocaleString("en-GH")+"."+(n%BigInt(100)).toString().padStart(2,"0")}
export function SubscriptionReport(){
 const [rows,setRows]=useState<Row[]|null>(null),[error,setError]=useState("");
 useEffect(()=>{let active=true;apiGet<Row[]>("/api/admin/subscription-report").then(r=>{if(active)setRows(r)}).catch(e=>{if(active)setError(apiErrorMessage(e,"Could not load report."))});return()=>{active=false}},[]);
 return <section className="mb-4 rounded-xl border bg-white p-4 clean-surface"><h2 className="font-semibold text-[#800020]">Recorded subscription receipts</h2><p className="my-2 text-xs text-slate-600">Current and previous 11 calendar months (UTC). Recorded cash receipts only; includes recorded Academy payments; excludes studio sales, unverified online payments and unpaid coverage grants.</p>{error&&<p role="alert">{error}</p>}{rows?<>{rows.length===0?<p className="text-sm">No recorded receipts in this period.</p>:<div className="overflow-x-auto"><table className="w-full text-sm"><thead><tr className="border-b text-left"><th className="p-2">Month</th><th>Plan</th><th>Payments</th><th className="text-right">Amount</th></tr></thead><tbody>{rows.map(r=><tr key={r.month+r.currency+r.plan} className="border-b"><td className="p-2">{r.month}</td><td className="capitalize">{r.plan}</td><td>{r.payments}</td><td className="text-right whitespace-nowrap">{r.currency} {money(r.amountMinor)}</td></tr>)}</tbody></table></div>}</>:!error&&<p>Loading receipts…</p>}</section>
}
