"use client";

import { useMemo, useState } from "react";
import {usePage,PageControls} from "@/components/atelier/PageControls";
import { useQuery } from "@tanstack/react-query";
import { CashMovementSummary } from "@/components/atelier/CashMovementSummary";
import { CashExpenses } from "@/components/atelier/CashExpenses";
import { Lock, Wallet } from "lucide-react";
import { apiGet } from "@/lib/api";
import { useNav } from "@/stores/nav";
import { useRole } from "@/stores/role";
import { formatCurrency, formatDate } from "@/lib/format";
import type { Order, Settings } from "@/lib/types";
import { PageHeader } from "@/components/atelier/PageHeader";
import { ResourceRegister } from "@/components/atelier/ResourceRegister";
import { SectionCard } from "@/components/atelier/SectionCard";
import { MetricCard } from "@/components/atelier/MetricCard";
import { EmptyState } from "@/components/atelier/EmptyState";
import { PremiumButton } from "@/components/atelier/PremiumButton";

/** Money in: every payment received, and what each order still owes. */
export default function Payments() {
  const { go } = useNav();
  const { canSeeBusiness, isOwner } = useRole();
  const canSee = canSeeBusiness();
  const { data: orders, isLoading, isError, refetch } = useQuery<Order[]>({ queryKey: ["orders"], queryFn: () => apiGet<Order[]>("/api/orders"), enabled: canSee });
  const { data: settings } = useQuery<Settings>({ queryKey: ["settings"], queryFn: () => apiGet<Settings>("/api/settings"), enabled: canSee });
  const [search,setSearch] = useState("");
  const [period,setPeriod] = useState("all");
  const [method,setMethod] = useState("all");

  const [receiptMonth,setReceiptMonth]=useState("all");
  const [balanceFilter,setBalanceFilter]=useState("all");
  const currency = settings?.currency || "GHS";

  const { payments, owing, received, month, outstanding } = useMemo(() => {
    const list = (orders || []).flatMap((o) => (o.payments || []).map((p) => ({ ...p, order: o })));
    list.sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
    const received = list.reduce((n, p) => n + Number(p.amount || 0), 0);
    const now = new Date();
    const month = list
      .filter((p) => { const d = new Date(p.date); return d.getMonth() === now.getMonth() && d.getFullYear() === now.getFullYear(); })
      .reduce((n, p) => n + Number(p.amount || 0), 0);
    const owing = (orders || [])
      
      .map((o) => ({ order: o, balance: Number(o.sellingPrice || 0) - (o.payments || []).reduce((n, p) => n + Number(p.amount || 0), 0) }))
      .filter((r) => r.balance > 0.005)
      .sort((a, b) => b.balance - a.balance);
    return { payments: list, owing, received, month, outstanding: owing.reduce((n, r) => n + r.balance, 0) };
  }, [orders]);

  const matches = (o: Order) => `${o.customer?.name ?? ""} ${o.garmentDesign ?? ""}`.toLowerCase().includes(search.trim().toLowerCase());
  const methods = Array.from(new Set(payments.map(p=>p.method).filter((m): m is string => typeof m === "string" && m.trim().length > 0)));
  const trend = Array.from({length:6},(_,i)=>{const d=new Date();d.setDate(1);d.setMonth(d.getMonth()-5+i);const key=`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}`;return {key,label:d.toLocaleDateString(undefined,{month:"short",year:"2-digit"}),amount:payments.filter(p=>{const t=new Date(p.date);return t.getFullYear()===d.getFullYear()&&t.getMonth()===d.getMonth()}).reduce((n,p)=>n+Number(p.amount||0),0)}});
  const monthKey=(date:string)=>{const d=new Date(date);return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}`};
  const filtered = payments.filter(p=> { const d=new Date(p.date), now=new Date(); return (receiptMonth==="all"||monthKey(p.date)===receiptMonth) && matches(p.order) && (method==="all" || p.method===method) && (period==="all" || (d.getMonth()===now.getMonth() && d.getFullYear()===now.getFullYear())); });
  const balances = owing.filter(r=>matches(r.order)&&(balanceFilter==="all"||(balanceFilter==="large"?r.balance>=1000: r.balance<1000)));
  const receiptsPage=usePage(filtered,3,JSON.stringify([search,period,method,receiptMonth]));
  const balancesPage=usePage(balances,3,JSON.stringify([search,balanceFilter]));
  const exportPayments = () => {
    if (!canSee || isError || isLoading) return;
    const cell = (v: unknown) => { const raw=String(v??""); const safe=typeof v==="string" && /^\s*[=+@-]/.test(raw) ? "\u0027"+raw : raw; return '"'+safe.replace(/"/g,'""')+'"'; };
    const csv = [["Date","Customer","Garment","Method","Amount", "Currency"],...filtered.map(p=>[p.date,p.order.customer?.name,p.order.garmentDesign,p.method,Number(p.amount),currency])].map(row=>row.map(cell).join(",")).join("\r\n");
    const url=URL.createObjectURL(new Blob(["\uFEFF",csv],{type:"text/csv;charset=utf-8"})); const a=document.createElement("a"); a.href=url; a.download="sewsiness-payments.csv"; a.click(); setTimeout(()=>URL.revokeObjectURL(url),1000);
  };
  if (!canSee) {
    return (
      <div className="@container px-3 pb-6 pt-4 sm:px-5 lg:pt-5 max-w-[820px] mx-auto w-full">
        <PageHeader eyebrow="Money" eyebrowIcon={Wallet} title="Payments" />
        <SectionCard><EmptyState icon={Lock} title="Payments are for the studio owner" description="Money received and owed is only shown to the owner." /></SectionCard>
      </div>
    );
  }

  return (
    <div className="@container px-3 pb-6 pt-4 sm:px-5 lg:pt-5 max-w-[1180px] mx-auto w-full">
      <PageHeader title="Financial House" />
      <section aria-label="Payment overview" className="mb-5 rounded-3xl bg-[#580F2B] p-5 text-white shadow-lg sm:p-6">
        <p className="text-sm font-medium text-[#E5C488]">Received this month</p>
        <p className="mt-2 break-words text-3xl font-semibold tabular-nums sm:text-4xl">{isLoading||isError?"—":formatCurrency(month,currency)}</p>
        <div className="mt-5 grid grid-cols-[repeat(auto-fit,minmax(min(100%,145px),1fr))] gap-3 border-t border-white/20 pt-4">
          <div className="min-w-0"><p className="text-xs text-[#E5C488]">Received, all time</p><p className="mt-1 break-words text-lg font-semibold tabular-nums">{isLoading||isError?"—":formatCurrency(received,currency)}</p></div>
          <div className="min-w-0"><p className="text-xs text-[#E5C488]">Still owed</p><p className="mt-1 break-words text-lg font-semibold tabular-nums">{isLoading||isError?"—":formatCurrency(outstanding,currency)}</p><p className="mt-1 text-xs text-white/80">{isLoading||isError?"Unavailable":owing.length+" orders with a balance"}</p></div>
        </div>
      </section>
      <details className="group mb-3 rounded-xl border border-[#EEDFE3] bg-white"><summary className="flex min-h-12 cursor-pointer list-none items-center justify-between px-4 py-3 text-sm font-semibold text-[#580F2B] [&::-webkit-details-marker]:hidden">Receipt trends<span aria-hidden="true" className="group-open:rotate-180">⌄</span></summary><div className="px-2 pb-2 sm:px-3">{!isLoading&&!isError&&settings&&<SectionCard title="Receipt trends" className="mb-5">
        <div className="grid gap-5 @min-[760px]:grid-cols-2">
          <div><div className="mb-3 flex flex-wrap items-center justify-between gap-2"><h3 className="text-sm font-semibold">Last six months</h3><button type="button" onClick={()=>{setReceiptMonth("all");setPeriod("all")}} className="inline-flex min-h-11 items-center text-sm text-[#580F2B] underline">All receipts</button></div>
            <div className="grid min-w-0 grid-cols-6 gap-1 sm:gap-2 items-end">{trend.map(t=><button key={t.key} type="button" aria-pressed={receiptMonth===t.key} aria-label={t.label+": "+formatCurrency(t.amount,currency)} onClick={()=>{setReceiptMonth(t.key);setPeriod("all")}} className="min-w-0 rounded-md p-1 hover:bg-[#F8F0F2]"><div className="flex h-28 items-end justify-center"><div className={`w-full max-w-10 rounded-t ${receiptMonth===t.key?"bg-[#800020]":"bg-[#D8B5C2]"}`} style={{height:Math.max(2,Math.max(0,t.amount)/Math.max(1,...trend.map(x=>x.amount))*100)+"%"}}/></div><span className="mt-1 block break-words text-[10px] text-stone-600">{t.label}</span></button>)}</div>
            <p className="mt-3 text-sm font-medium" aria-live="polite">{receiptMonth==="all"?"Select a month to explore receipts":formatCurrency(trend.find(t=>t.key===receiptMonth)?.amount||0,currency)+" recorded in selected month"}</p>
          </div>
          <div><h3 className="text-sm font-semibold">Largest outstanding balances</h3>{owing.length?owing.slice(0,3).map(r=><button key={r.order.id} type="button" onClick={()=>go("order",{id:r.order.id})} className="flex w-full items-center justify-between gap-3 border-b py-3 text-left text-sm"><span className="min-w-0 truncate">{r.order.customer?.name||r.order.garmentDesign}</span><span className="shrink-0 font-semibold text-[#800020]">{formatCurrency(r.balance,currency)}</span></button>):<p className="mt-2 text-sm text-stone-500">No outstanding balances recorded.</p>}</div>
        </div>
        <p className="mt-3 text-xs text-stone-500">Receipts are not profit. Ready-to-wear sales and other income are excluded; historical currency changes cannot be reconstructed.</p>
      </SectionCard>}
      </div></details>
      {isOwner()&&<details className="mb-3 rounded-xl border border-[#EEDFE3] bg-white"><summary className="min-h-12 cursor-pointer px-4 py-3 text-sm font-semibold text-[#580F2B]">Cash movement</summary><CashMovementSummary orders={orders||[]} currency={currency} unavailable={isLoading||isError||!settings}/></details>}
      {isOwner()&&<>{(["supplier","wage"] as const).map(kind=><details key={kind} className="mb-3 rounded-xl border border-[#EEDFE3] bg-white"><summary className="min-h-12 cursor-pointer px-4 py-3 text-sm font-semibold text-[#580F2B]">{kind==="supplier"?"Suppliers":"Wages"}</summary><ResourceRegister kind={kind} currency={currency}/></details>)}</>}
      <SectionCard className="mb-5"><div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,190px),1fr))] gap-3"><input aria-label="Search payments and balances" placeholder="Customer or garment" className="min-w-0 min-h-12 rounded-xl border bg-white px-3 text-base" value={search} onChange={e=>{setSearch(e.target.value);}}/><select aria-label="Payment period" className="w-full min-w-0 min-h-12 rounded-xl border bg-white px-3 text-base" value={period} onChange={e=>{setPeriod(e.target.value);setReceiptMonth("all");}}><option value="all">All time</option><option value="month">This month</option></select><select aria-label="Payment method" className="w-full min-w-0 min-h-12 rounded-xl border bg-white px-3 text-base" value={method} onChange={e=>{setMethod(e.target.value);}}><option value="all">All methods</option>{methods.map(m=><option key={m} value={m}>{m}</option>)}</select><PremiumButton disabled={isLoading||isError||!filtered.length} onClick={exportPayments}>Export payments</PremiumButton></div><div className="mt-3 flex flex-wrap items-center justify-between gap-2"><p role="status" className="text-sm text-stone-600">{receiptMonth!=="all"&&`Selected month: ${receiptMonth} · `}Filtered receipts: {isLoading||isError?"—":formatCurrency(filtered.reduce((n,p)=>n+Number(p.amount||0),0),currency)} · {isLoading||isError?"—":filtered.length} transactions</p><button type="button" className="min-h-12 text-sm text-[#800020] underline" onClick={()=>{setSearch("");setPeriod("all");setMethod("all");setReceiptMonth("all");setBalanceFilter("all")}}>Reset filters</button></div></SectionCard>
      <details className="mb-3 rounded-xl border border-[#EEDFE3] bg-white"><summary className="min-h-12 cursor-pointer px-4 py-3 text-sm font-semibold text-[#580F2B]">Expenses</summary><CashExpenses currency={currency}/></details>
      <div className="grid grid-cols-1 gap-5 @min-[760px]:grid-cols-2">
        <SectionCard title="Balances to collect">
          <label className="mb-3 block text-xs">Balance range<select value={balanceFilter} onChange={e=>setBalanceFilter(e.target.value)} className="mt-1 block w-full min-h-12 rounded-xl border p-2 text-base"><option value="all">All balances</option><option value="large">1,000 {currency} and above</option><option value="small">Below 1,000 {currency}</option></select></label>
          {isLoading ? <p className="p-6 text-sm text-stone-400">Loading…</p> : isError ? <p role="alert" className="p-5 text-sm">Could not load balances. <button className="underline" onClick={()=>void refetch()}>Retry</button></p> : balances.length === 0 ? (
            <EmptyState icon={Wallet} title={owing.length?"No matching balances":"Nothing owed"} description={owing.length?"Try another search.":"Every order is paid up."} />
          ) : (
            <ul className="divide-y divide-[#EEDFE3]">
              {balancesPage.items.map(({ order, balance }) => (
                <li key={order.id}>
                  <button type="button" onClick={() => go("order", { id: order.id })} className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left hover:bg-[#FBF1F3]">
                    <span className="min-w-0"><span className="block truncate text-sm font-medium text-[#2F151B]">{order.garmentDesign}</span><span className="block text-xs text-stone-500">{order.customer?.name || "-"}</span></span>
                    <span className="text-sm font-semibold tabular-nums text-[#650019]">{formatCurrency(balance, currency)}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        {!isError&&!isLoading&&<PageControls {...balancesPage}/>}
        </SectionCard>
        <SectionCard title="Payment history">
          {isLoading ? <p className="p-6 text-sm text-stone-400">Loading…</p> : isError ? <p role="alert" className="p-5 text-sm">Could not load payments. <button className="underline" onClick={()=>void refetch()}>Retry</button></p> : filtered.length === 0 ? (
            <EmptyState icon={Wallet} title={payments.length?"No matching payments":"No payments yet"} description={payments.length?"Adjust your filters.":"Open an order and record the deposit to see it here."}
              action={<PremiumButton size="sm" onClick={() => go("orders")}>Open orders</PremiumButton>} />
          ) : (
            <ul className="divide-y divide-[#EEDFE3]">
              {receiptsPage.items.map((p) => (
                <li key={p.id}>
                  <button type="button" onClick={() => go("order", { id: p.order.id })} className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left hover:bg-[#FBF1F3]">
                    <span className="min-w-0"><span className="block truncate text-sm font-medium text-[#2F151B]">{p.order.customer?.name || "-"} · {p.order.garmentDesign}</span><span className="block text-xs text-stone-500">{formatDate(p.date)}{p.method ? ` · ${p.method}` : ""}</span></span>
                    <span className="text-sm font-semibold tabular-nums text-emerald-700">{formatCurrency(Number(p.amount), currency)}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
          {!isError&&!isLoading&&<PageControls {...receiptsPage}/>}
        </SectionCard>
      </div>
    </div>
  );
}
