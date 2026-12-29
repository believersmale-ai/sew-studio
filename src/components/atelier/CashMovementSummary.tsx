"use client";
import {useState} from "react";
import {useQuery} from "@tanstack/react-query";
import {apiGet} from "@/lib/api";
import {formatCurrency} from "@/lib/format";
import {SectionCard} from "@/components/atelier/SectionCard";
import type {Order} from "@/lib/types";
type Expense={amount:string;currency:string;category:string};
export function CashMovementSummary({orders,currency,unavailable}:{orders:Order[];currency:string;unavailable:boolean}){
 const [month,setMonth]=useState(new Date().toISOString().slice(0,7));
 const q=useQuery({queryKey:["cash-expenses",month],queryFn:()=>apiGet<Expense[]>("/api/financial-house/expenses?month="+month)});
 const totals=new Map<string,{inflow:number;outflow:number}>();
 const get=(c:string)=>{if(!totals.has(c))totals.set(c,{inflow:0,outflow:0});return totals.get(c)!;};
 get(currency);
 for(const o of orders)for(const p of o.payments||[]){const d=new Date(p.date);if(Number.isFinite(d.getTime())&&d.toISOString().slice(0,7)===month)get(currency).inflow+=Math.round(Number(p.amount||0)*100);}
 for(const e of q.data||[])get(e.currency).outflow+=Math.round(Number(e.amount)*100);
 const ready=!unavailable&&!q.isLoading&&!q.isError;
 const exportCsv=()=>{if(!ready)return;const rows=[["Month UTC","Currency","Recorded order receipts","Recorded cash expenses","Difference"],...[...totals].map(([c,v])=>[month,c,(v.inflow/100).toFixed(2),(v.outflow/100).toFixed(2),((v.inflow-v.outflow)/100).toFixed(2)])];const url=URL.createObjectURL(new Blob([rows.map(r=>r.join(",")).join("\r\n")],{type:"text/csv;charset=utf-8"}));const a=document.createElement("a");a.href=url;a.download="recorded-cash-"+month+".csv";a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);};
 return <SectionCard title="Monthly recorded cash movement" description="Order receipts less recorded cash expenses. Not a complete cash flow statement or profit calculation." className="mb-5">
 <div className="flex flex-wrap items-end gap-3"><label className="text-sm">Month (UTC)<input type="month" min="2000-01" max="2099-12" className="block rounded-lg border p-2" value={month} onChange={e=>{if(/^20\d{2}-(0[1-9]|1[0-2])$/.test(e.target.value))setMonth(e.target.value)}}/></label><button disabled={!ready} className="rounded-lg border px-3 py-2 text-sm disabled:opacity-50" onClick={exportCsv}>Export CSV</button></div>
 {!ready?<p className="mt-3 text-sm" role="status">{q.isError||unavailable?"Complete report unavailable. Check receipt and expense records.":"Loading report…" }{q.isError&&<button className="underline" onClick={()=>void q.refetch()}>Retry expenses</button>}</p>:<div className="mt-3 space-y-3">{[...totals].map(([c,v])=><div key={c} className="rounded-lg border p-3"><strong>{c}</strong><div className="mt-2 grid gap-3 sm:grid-cols-3">{[["Order receipts",v.inflow],["Recorded expenses",v.outflow],["Difference",v.inflow-v.outflow]].map(([label,n])=><div key={label}><p className="text-xs text-stone-600">{label}</p><p className="text-lg font-semibold text-[#800020]">{formatCurrency(Number(n)/100,c)}</p></div>)}</div></div>)}</div>}
 <p className="mt-3 text-xs text-stone-500">Order receipts use the current studio currency, as in the existing Payments view. Historical currency changes cannot be reconstructed. Other income, shop sales, opening balances, transfers, unrecorded expenses and unpaid obligations are excluded. Different currencies are not combined.</p>
 </SectionCard>
}
